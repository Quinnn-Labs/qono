package study

import (
	"context"
	"encoding/base64"
	"errors"
	"strings"
	"time"
	"unicode/utf8"

	"encore.dev/beta/errs"
	"encore.dev/rlog"

	"encore.app/study/generate"
	"encore.app/study/store"
)

// The app writes and edits notes itself, through the Interlude SDK, under
// each table's access rules. These endpoints are the parts that need the AI
// or the API key.

// askSources is how many notes a question across all notes reads.
const askSources = 5

// sourceAskPassages is how many of a resource's passages a question about
// that resource reads: the best matches, topped up from its opening pages
// when few match (as for "give me a rundown").
const sourceAskPassages = 8

// askPassages is how many document passages a question about one note
// reads, beside the note.
const askPassages = 4

// guideRefs is how many document passages a study guide reads, and
// guideQueryChars how much of the note picks them.
const (
	guideRefs       = 3
	guideQueryChars = 4000
)

// maxSourceChars caps each note's text sent with a question, so five long
// notes still fit a small open model's context.
const maxSourceChars = 12_000

// ReadHandwriting turns a handwritten note's pages into text and stores it as
// the note's text, so the AI can study from it and questions can find it.
//
//encore:api auth method=POST path=/notes/:id/handwriting
func (s *Service) ReadHandwriting(ctx context.Context, id string, p *ReadHandwritingParams) (*NoteText, error) {
	// The app saves its pages before sending them, so every change up to now
	// is in this read.
	start := time.Now()
	b, err := s.ai()
	if err != nil {
		return nil, err
	}
	if !b.gen.CanSee() {
		return nil, unavailable("reading handwriting needs an AI model that sees images, which this server doesn't have")
	}
	l := s.learner()
	note, err := s.note(ctx, l, id)
	if err != nil {
		return nil, err
	}
	if note.Kind != store.KindHandwritten {
		return nil, invalid("only handwritten notes can be read")
	}
	pages := make([]generate.Image, len(p.Pages))
	for i, pg := range p.Pages {
		data, err := base64.StdEncoding.DecodeString(pg.Data)
		if err != nil || len(data) > maxPageBytes {
			return nil, invalid("a page image could not be read")
		}
		pages[i] = generate.Image{Bytes: data, MediaType: pg.MediaType}
	}
	if err := s.spend(ctx, l, b, store.GenerateHandwriting); err != nil {
		return nil, err
	}
	text, err := b.gen.ReadHandwriting(ctx, pages)
	if err != nil {
		return nil, generationError(err)
	}
	updated, err := l.SetText(ctx, id, text, b.gen.Name())
	if err != nil {
		return nil, internal("saving the text", err)
	}
	// So the server does not read it again (see inkhook.go).
	if err := s.store.Owner(l.ID).InkRead(ctx, id, start); err != nil {
		rlog.Error("marking handwriting read", "note", id, "err", err)
	}
	return &NoteText{Text: updated.Text, By: updated.TextBy}, nil
}

// TranscribeLecture turns a lecture note's recording into text.
//
//encore:api auth method=POST path=/notes/:id/transcribe
func (s *Service) TranscribeLecture(ctx context.Context, id string) (*NoteText, error) {
	b, err := s.ai()
	if err != nil {
		return nil, err
	}
	if b.speech == nil {
		return nil, unavailable("transcribing lectures needs a speech-to-text model, which this server doesn't have")
	}
	l := s.learner()
	note, err := s.note(ctx, l, id)
	if err != nil {
		return nil, err
	}
	if note.Kind != store.KindLecture || note.AudioFileID == "" {
		return nil, invalid("this note has no recording")
	}
	rec, err := l.Recording(ctx, note.AudioFileID)
	switch {
	case errors.Is(err, store.ErrNotFound):
		return nil, &errs.Error{Code: errs.NotFound, Message: "the recording is gone"}
	case errors.Is(err, store.ErrNotARecording):
		return nil, invalid("this recording is too long to transcribe in one go; keep lectures under 90 minutes")
	case err != nil:
		return nil, internal("fetching the recording", err)
	}
	if err := s.spend(ctx, l, b, store.GenerateTranscribe); err != nil {
		return nil, err
	}
	text, err := b.speech.Transcribe(ctx, rec.Bytes, rec.Name)
	if err != nil {
		return nil, generationError(err)
	}
	if strings.TrimSpace(text) == "" {
		return nil, invalid("couldn't hear any speech in this recording")
	}
	updated, err := l.SetText(ctx, id, text, "whisper")
	if err != nil {
		return nil, internal("saving the transcript", err)
	}
	return &NoteText{Text: updated.Text, By: updated.TextBy}, nil
}

// WriteStudyGuide writes a study guide for a note and stores it on the note.
//
//encore:api auth method=POST path=/notes/:id/guide
func (s *Service) WriteStudyGuide(ctx context.Context, id string) (*StudyGuide, error) {
	b, err := s.ai()
	if err != nil {
		return nil, err
	}
	l := s.learner()
	note, err := s.note(ctx, l, id)
	if err != nil {
		return nil, err
	}
	if utf8.RuneCountInString(strings.TrimSpace(note.Text)) < minNotesChars {
		return nil, invalid(needsWords(note.Kind))
	}
	if err := s.spend(ctx, l, b, store.GenerateGuide); err != nil {
		return nil, err
	}
	var refs []generate.Source
	if note.SubjectID != "" {
		// The note's words pick the passages, as a question's would.
		query := note.Title + "\n" + clipRunes(note.Text, guideQueryChars)
		refs = generate.Matching(query, passageSources(s.passages(ctx, l, note.SubjectID)), guideRefs)
	}
	guide, err := b.gen.StudyGuide(ctx, note.Title, clipRunes(note.Text, maxNotesChars), refs)
	if err != nil {
		return nil, generationError(err)
	}
	if err := l.SetGuide(ctx, id, guide, b.gen.Name()); err != nil {
		return nil, internal("saving the study guide", err)
	}
	return &StudyGuide{Guide: guide, By: b.gen.Name()}, nil
}

// SummarizeResources makes an exam-focused study summary from selected resources.
//
//encore:api auth method=POST path=/subjects/:id/summarize
func (s *Service) SummarizeResources(ctx context.Context, id string, p *SummarizeParams) (*StudyGuide, error) {
	b, err := s.ai()
	if err != nil {
		return nil, err
	}
	if len(p.SourceIDs) == 0 {
		return nil, invalid("choose at least one resource")
	}
	all := s.passages(ctx, s.learner(), id)
	selected := map[string]bool{}
	for _, sid := range p.SourceIDs {
		selected[strings.TrimSpace(sid)] = true
	}
	refsBySource := map[string][]generate.Source{}
	seen := map[string]bool{}
	for _, ps := range all {
		if selected[ps.SourceID] {
			refsBySource[ps.SourceID] = append(refsBySource[ps.SourceID], generate.Source{ID: ps.SourceID, Title: ps.SourceTitle + " · " + ps.Place, Text: ps.Text})
			seen[ps.SourceID] = true
		}
	}
	if len(seen) != len(selected) {
		return nil, invalid("one or more selected resources are unavailable")
	}
	if len(seen) == 0 {
		return nil, invalid("Qono has no text from those resources")
	}
	// Keep requests manageable while sampling throughout each selected source,
	// so a long textbook contributes later sections as well as its opening.
	refs := make([]generate.Source, 0, len(selected)*4)
	for _, sid := range p.SourceIDs {
		for _, ref := range spread(refsBySource[strings.TrimSpace(sid)], 4) {
			refs = append(refs, ref)
		}
	}
	if err := s.spend(ctx, s.learner(), b, store.GenerateGuide); err != nil {
		return nil, err
	}
	var material strings.Builder
	material.WriteString("Create a concise exam-cram summary. Prioritize important points, definitions, formulas, and likely testable distinctions. Use only the selected resource material.\n\n")
	remaining := 16000 - utf8.RuneCountInString(material.String())
	for _, ref := range refs {
		if remaining <= 0 {
			break
		}
		piece := ref.Title + "\n" + ref.Text + "\n\n"
		piece = clipRunes(piece, remaining)
		material.WriteString(piece)
		remaining -= utf8.RuneCountInString(piece)
	}
	guide, err := b.gen.StudyGuide(ctx, "Summary", material.String(), nil)
	if err != nil {
		return nil, generationError(err)
	}
	return &StudyGuide{Guide: guide, By: b.gen.Name()}, nil
}

// Ask answers a question from the learner's notes: one note, or the ones
// across all their notes that best match the question.
//
//encore:api auth method=POST path=/ask
func (s *Service) Ask(ctx context.Context, p *AskParams) (*AskResponse, error) {
	b, err := s.ai()
	if err != nil {
		return nil, err
	}
	l := s.learner()
	question := strings.TrimSpace(p.Question)
	if contextText := strings.TrimSpace(p.Context); contextText != "" {
		if utf8.RuneCountInString(contextText) > maxNotesChars {
			contextText = clipRunes(contextText, maxNotesChars)
		}
		if err := s.spend(ctx, l, b, store.GenerateAsk); err != nil {
			return nil, err
		}
		sources := []generate.Source{{ID: "summary", Title: "Selected resource summary", Text: contextText}}
		ans, err := b.gen.Ask(ctx, question, sources)
		if err != nil {
			return nil, generationError(err)
		}
		out := &AskResponse{Answer: ans.Text, By: b.gen.Name(), Sources: []AnswerSource{}}
		for range ans.Sources {
			out.Sources = append(out.Sources, AnswerSource{ID: "summary", Title: "Selected resource summary", Kind: "source"})
		}
		return out, nil
	}
	if len(p.SourceIDs) > 0 {
		all := s.passages(ctx, l, "")
		selected := map[string]bool{}
		for _, id := range p.SourceIDs {
			selected[strings.TrimSpace(id)] = true
		}
		var refs []generate.Source
		cites := map[string]AnswerSource{}
		for _, ps := range all {
			if selected[ps.SourceID] {
				refs = append(refs, generate.Source{ID: ps.SourceID, Title: ps.SourceTitle + " · " + ps.Place, Text: ps.Text})
				cites[ps.SourceID] = AnswerSource{ID: ps.SourceID, Title: ps.SourceTitle, Kind: "source", SubjectID: ps.SubjectID}
			}
		}
		if len(cites) != len(selected) {
			return nil, invalid("one or more selected resources are unavailable")
		}
		if err := s.spend(ctx, l, b, store.GenerateAsk); err != nil {
			return nil, err
		}
		ans, err := b.gen.Ask(ctx, question, generate.Matching(question, refs, sourceAskPassages))
		if err != nil {
			return nil, generationError(err)
		}
		out := &AskResponse{Answer: ans.Text, By: b.gen.Name(), Sources: []AnswerSource{}}
		logged := make([]store.MessageSource, 0, len(ans.Sources))
		for _, sid := range ans.Sources {
			c := cites[sid]
			out.Sources = append(out.Sources, c)
			logged = append(logged, store.MessageSource{ID: c.ID, Title: c.Title, Kind: c.Kind, SubjectID: c.SubjectID})
		}
		if err := l.AddExchange(ctx, "", "", question, ans.Text, logged, b.gen.Name()); err != nil {
			rlog.Error("logging a chat exchange", "err", err)
		}
		return out, nil
	}
	if id := strings.TrimSpace(p.SourceID); id != "" {
		return s.askSource(ctx, b, l, id, question)
	}

	// A question about one note reads that note and the passages of its
	// subject's documents that match the question. A question across all
	// notes ranks every note and every document passage together.
	var (
		notes     []*store.Note
		subjectID string
		one       = strings.TrimSpace(p.NoteID) != ""
	)
	if one {
		note, err := s.note(ctx, l, strings.TrimSpace(p.NoteID))
		if err != nil {
			return nil, err
		}
		notes, subjectID = []*store.Note{note}, note.SubjectID
	} else {
		var err error
		if notes, err = l.Notes(ctx); err != nil {
			return nil, internal("reading your notes", err)
		}
	}
	all := make([]generate.Source, 0, len(notes))
	cites := map[string]AnswerSource{}
	for _, n := range notes {
		if strings.TrimSpace(n.Text) == "" {
			continue
		}
		all = append(all, generate.Source{ID: n.ID, Title: titleOr(n.Title), Text: clipRunes(n.Text, maxSourceChars)})
		cites[n.ID] = AnswerSource{ID: n.ID, Title: titleOr(n.Title), Kind: "note", SubjectID: n.SubjectID}
	}
	var passages []store.Passage
	if !one || subjectID != "" {
		passages = s.passages(ctx, l, subjectID)
	}
	for _, ps := range passages {
		cites[ps.SourceID] = AnswerSource{ID: ps.SourceID, Title: ps.SourceTitle, Kind: "source", SubjectID: ps.SubjectID}
	}
	refs := passageSources(passages)

	var sources []generate.Source
	if one {
		sources = append(all, generate.Matching(question, refs, askPassages)...)
	} else {
		sources = generate.Rank(question, append(all, refs...), askSources)
	}

	if err := s.spend(ctx, l, b, store.GenerateAsk); err != nil {
		return nil, err
	}
	ans, err := b.gen.Ask(ctx, question, sources)
	if err != nil {
		return nil, generationError(err)
	}
	out := &AskResponse{Answer: ans.Text, By: b.gen.Name(), Sources: []AnswerSource{}}
	logged := make([]store.MessageSource, 0, len(ans.Sources))
	for _, id := range ans.Sources {
		c := cites[id]
		out.Sources = append(out.Sources, c)
		logged = append(logged, store.MessageSource{ID: id, Title: c.Title, Kind: c.Kind, SubjectID: c.SubjectID})
	}
	if err := l.AddExchange(ctx, strings.TrimSpace(p.NoteID), "", question, ans.Text, logged, b.gen.Name()); err != nil {
		// The answer is still worth showing; only the history misses it.
		rlog.Error("logging a chat exchange", "err", err)
	}
	return out, nil
}

// askSource answers a question about one resource from its own text: the
// passages that best match the question, and its opening passages when few
// do, so a broad question still has something to go on.
func (s *Service) askSource(ctx context.Context, b brain, l *store.Learner, id, question string) (*AskResponse, error) {
	src, err := l.Source(ctx, id)
	if errors.Is(err, store.ErrNotFound) {
		return nil, &errs.Error{Code: errs.NotFound, Message: "that resource is gone"}
	}
	if err != nil {
		return nil, internal("reading the resource", err)
	}
	passages, err := l.SourcePassages(ctx, src)
	if err != nil {
		return nil, internal("reading the resource", err)
	}
	if len(passages) == 0 {
		return nil, invalid("Qono has no text from this resource to answer from")
	}
	refs := passageSources(passages)
	sources := generate.Matching(question, refs, sourceAskPassages)
	picked := map[string]bool{}
	for _, r := range sources {
		picked[r.Title+"\x00"+r.Text] = true
	}
	for _, r := range refs {
		if len(sources) >= sourceAskPassages {
			break
		}
		if !picked[r.Title+"\x00"+r.Text] {
			sources = append(sources, r)
		}
	}

	if err := s.spend(ctx, l, b, store.GenerateAsk); err != nil {
		return nil, err
	}
	ans, err := b.gen.Ask(ctx, question, sources)
	if err != nil {
		return nil, generationError(err)
	}
	cite := AnswerSource{ID: src.ID, Title: src.Title, Kind: "source", SubjectID: src.SubjectID}
	out := &AskResponse{Answer: ans.Text, By: b.gen.Name(), Sources: []AnswerSource{}}
	logged := []store.MessageSource{}
	for range ans.Sources {
		out.Sources = append(out.Sources, cite)
		logged = append(logged, store.MessageSource{ID: cite.ID, Title: cite.Title, Kind: cite.Kind, SubjectID: cite.SubjectID})
	}
	if err := l.AddExchange(ctx, "", src.ID, question, ans.Text, logged, b.gen.Name()); err != nil {
		rlog.Error("logging a chat exchange", "err", err)
	}
	return out, nil
}

// DeleteNote deletes a note for good, with its pages, chat and recording.
// The app moves notes to the bin itself; this empties them from it.
//
//encore:api auth method=DELETE path=/notes/:id
func (s *Service) DeleteNote(ctx context.Context, id string) error {
	err := s.learner().PurgeNote(ctx, id)
	if errors.Is(err, store.ErrNotFound) {
		return &errs.Error{Code: errs.NotFound, Message: "no such note"}
	}
	if err != nil {
		return internal("deleting the note", err)
	}
	return nil
}

// passages reads the passages of the learner's documents: one subject's, or
// (subjectID empty) every subject's. Documents only add to an answer, so a
// failure to read them is logged and the answer goes on without them.
func (s *Service) passages(ctx context.Context, l *store.Learner, subjectID string) []store.Passage {
	ps, err := l.Passages(ctx, subjectID)
	if err != nil {
		rlog.Error("reading document passages", "subject", subjectID, "err", err)
		return nil
	}
	return ps
}

// passageSources turns passages into sources for the AI. Each carries its
// document's ID, so citing any passage cites the document, and its title
// says where in the document it is.
func passageSources(ps []store.Passage) []generate.Source {
	out := make([]generate.Source, len(ps))
	for i, p := range ps {
		title := p.SourceTitle
		if p.Place != "" {
			title += " · " + p.Place
		}
		out[i] = generate.Source{ID: p.SourceID, Title: title, Text: p.Text}
	}
	return out
}

// note reads one of the learner's notes, turning "not found" into a 404.
func (s *Service) note(ctx context.Context, l *store.Learner, id string) (*store.Note, error) {
	note, err := l.Note(ctx, id)
	if errors.Is(err, store.ErrNotFound) {
		return nil, &errs.Error{Code: errs.NotFound, Message: "no such note"}
	}
	if err != nil {
		return nil, internal("reading the note", err)
	}
	return note, nil
}

func needsWords(kind string) string {
	switch kind {
	case store.KindHandwritten:
		return "Qono hasn't read this handwriting yet, or there's too little of it"
	case store.KindLecture:
		return "this lecture hasn't been transcribed yet"
	}
	return "this note needs a few more sentences first"
}

func titleOr(t string) string {
	if strings.TrimSpace(t) == "" {
		return "Untitled note"
	}
	return t
}
