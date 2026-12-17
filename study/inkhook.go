package study

import (
	"context"
	"errors"
	"io"
	"net/http"
	"strings"
	"time"

	"encore.dev/beta/errs"
	"encore.dev/cron"
	"encore.dev/rlog"
	interlude "github.com/quinnn-labs/interlude-go"

	"encore.app/study/generate"
	"encore.app/study/ink"
	"encore.app/study/store"
)

// Reading handwriting without the app. The app reads a note when the
// learner closes it, but only if it gets the chance: the app may be closed,
// offline or killed first. So Interlude also sends every change to a note's
// pages here (a webhook), and a job reads each note once its pages have been
// still for quietFor. The app's read, when it happens, marks the note read,
// so the job does not read it again.
//
// The job runs on the server's AI key, since a learner's own key never
// leaves their device, and counts against the daily handwriting limit.

// quietFor is how long a note's pages must go unchanged before the job
// reads it: long enough that a learner pausing mid-page is not read.
const quietFor = 2 * time.Minute

// inkBatch is how many notes one run reads.
const inkBatch = 10

// maxHookBytes caps a webhook body. Interlude truncates large rows itself.
const maxHookBytes = 8 << 20

// InterludeHook receives row changes from Interlude. It records each change
// to a note's pages; anything else is acknowledged and ignored.
//
//encore:api public raw method=POST path=/hooks/interlude
func (s *Service) InterludeHook(w http.ResponseWriter, req *http.Request) {
	secret := strings.TrimSpace(secrets.InterludeWebhookSecret)
	if secret == "" {
		http.Error(w, "webhooks are not set up on this server", http.StatusNotFound)
		return
	}
	body, err := io.ReadAll(io.LimitReader(req.Body, maxHookBytes))
	if err != nil {
		http.Error(w, "could not read the body", http.StatusBadRequest)
		return
	}
	event, err := interlude.VerifyWebhook(body, req.Header.Get("Interlude-Signature"), secret, 0)
	if err != nil {
		http.Error(w, "bad signature", http.StatusUnauthorized)
		return
	}
	if event.Table == store.PagesTable && (event.Type == "insert" || event.Type == "update") {
		if err := s.store.PageChanged(req.Context(), event.Record, event.Truncated); err != nil {
			// Interlude retries until it gets a 2xx.
			rlog.Error("recording a page change", "delivery", event.ID, "err", err)
			http.Error(w, "try again", http.StatusServiceUnavailable)
			return
		}
	}
	w.WriteHeader(http.StatusNoContent)
}

var _ = cron.NewJob("read-handwriting", cron.JobConfig{
	Title:    "Read handwritten notes nobody is writing in any more",
	Every:    1 * cron.Minute,
	Endpoint: ReadQuietHandwriting,
})

// ReadQuietHandwriting reads handwritten notes whose pages changed after
// their last read and have been still for quietFor.
//
//encore:api private
func (s *Service) ReadQuietHandwriting(ctx context.Context) error {
	if strings.TrimSpace(secrets.InterludeWebhookSecret) == "" || !s.gen.CanSee() {
		return nil
	}
	due, err := s.store.DueInk(ctx, time.Now().Add(-quietFor), inkBatch)
	if err != nil {
		return err
	}
	for _, d := range due {
		if err := s.readQuiet(ctx, d); err != nil {
			// Left due, so the next run tries again.
			rlog.Error("reading handwriting", "note", d.NoteID, "err", err)
		}
	}
	return nil
}

// readQuiet reads one note. It marks the note read whenever there is
// nothing more to do, including when the read is refused or the AI fails:
// retrying every minute would only spend the learner's daily limit, and the
// app still offers a retry.
func (s *Service) readQuiet(ctx context.Context, d store.DueInk) error {
	start := time.Now()
	o := s.store.Owner(d.OwnerID)
	done := func() error { return o.InkRead(ctx, d.NoteID, start) }

	note, err := o.Note(ctx, d.NoteID)
	if errors.Is(err, store.ErrNotFound) {
		return done()
	}
	if err != nil {
		return err
	}
	if note.Kind != store.KindHandwritten || note.InBin {
		return done()
	}
	pages, err := o.Pages(ctx, d.NoteID)
	if err != nil {
		return err
	}
	var images []generate.Image
	for _, p := range pages {
		if !p.Inked() || len(images) == maxInkPages {
			continue
		}
		data, err := ink.PNG(p)
		if err != nil {
			return err
		}
		if len(data) > maxPageBytes {
			continue
		}
		images = append(images, generate.Image{Bytes: data, MediaType: "image/png"})
	}
	if len(images) == 0 {
		return done()
	}

	b := brain{gen: s.gen, speech: s.transcriber}
	if err := s.spend(ctx, o, b, store.GenerateHandwriting); err != nil {
		if errs.Code(err) == errs.ResourceExhausted {
			rlog.Info("not reading handwriting: the learner's daily limit is used up", "note", d.NoteID)
			return done()
		}
		return err
	}
	text, err := b.gen.ReadHandwriting(ctx, images)
	if err != nil {
		rlog.Warn("the AI could not read handwriting", "note", d.NoteID, "err", err)
		return done()
	}
	if err := o.SetText(ctx, d.NoteID, text, b.gen.Name()); err != nil && !errors.Is(err, store.ErrNotFound) {
		return err
	}
	return done()
}
