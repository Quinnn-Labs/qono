package store

import (
	"bytes"
	"context"
	"errors"
	"fmt"

	interlude "github.com/quinnn-labs/interlude-go"
)

// Source is a document in a subject's knowledge base.
type Source struct {
	ID          string
	SubjectID   string
	Title       string
	Kind        string
	Sections    int
	FileID      string
	CoverFileID string
}

func sourceFrom(r interlude.Row) *Source {
	return &Source{
		ID:          str(r["id"]),
		SubjectID:   str(r["subject_id"]),
		Title:       str(r["title"]),
		Kind:        str(r["kind"]),
		Sections:    toInt(r["sections"]),
		FileID:      str(r["file_id"]),
		CoverFileID: str(r["cover_file_id"]),
	}
}

// Source kinds.
const (
	SourcePDF    = "pdf"
	SourceSlides = "slides"
)

// Passage is one piece of a source's text.
type Passage struct {
	// Place says where in the document it is, such as "Pages 3–4".
	Place string
	Text  string
	// SourceID, SourceTitle and SubjectID are set when passages are read
	// back.
	SourceID, SourceTitle, SubjectID string
}

// NewSource is a document about to join a subject's knowledge base.
type NewSource struct {
	SubjectID, Title, FileName, Kind string
	Sections                         int
	Passages                         []Passage
	// FileID is the learner's upload, kept to read. CoverFileID is from
	// SaveCover, or empty.
	FileID, CoverFileID string
}

// HasSubject reports whether the learner has this subject.
func (l *Learner) HasSubject(ctx context.Context, id string) (bool, error) {
	_, err := l.as.Table(SubjectsTable).Get(ctx, id)
	if err = notFound(err); err == ErrNotFound {
		return false, nil
	}
	return err == nil, err
}

// AddSource writes a source and its passages. The source is marked ready
// only once every passage is written; if writing fails partway, what was
// written is deleted.
func (l *Learner) AddSource(ctx context.Context, n NewSource) (*Source, error) {
	row, err := l.as.Table(SourcesTable).Insert(ctx, interlude.Row{
		"owner_id":      l.ID,
		"subject_id":    n.SubjectID,
		"title":         n.Title,
		"file_name":     n.FileName,
		"kind":          n.Kind,
		"sections":      n.Sections,
		"file_id":       nullIfEmpty(n.FileID),
		"cover_file_id": nullIfEmpty(n.CoverFileID),
		"ready":         false,
	})
	if err != nil {
		return nil, err
	}
	src := sourceFrom(row)
	writes := make([]func() error, len(n.Passages))
	for i, p := range n.Passages {
		row := interlude.Row{
			"owner_id": l.ID, "source_id": src.ID, "subject_id": n.SubjectID,
			"position": i, "place": p.Place, "text": p.Text,
		}
		writes[i] = func() error { _, err := l.as.Table(PassagesTable).Insert(ctx, row); return err }
	}
	if err := runBounded(ctx, writeConcurrency, writes); err != nil {
		if derr := l.DeleteSource(context.WithoutCancel(ctx), src.ID); derr != nil {
			err = fmt.Errorf("%w (and cleaning up: %v)", err, derr)
		}
		return nil, err
	}
	if _, err := l.as.Table(SourcesTable).Update(ctx, src.ID, interlude.Row{"ready": true}); err != nil {
		return nil, err
	}
	return src, nil
}

// DeleteSource deletes a source: its passages, file and cover, then the
// source. The source goes last, so a failure partway leaves it listed for
// the learner to delete again.
func (l *Learner) DeleteSource(ctx context.Context, id string) error {
	row, err := l.as.Table(SourcesTable).Get(ctx, id)
	if err != nil {
		return notFound(err)
	}
	src := sourceFrom(row)
	if err := l.deleteMine(ctx, PassagesTable, "source_id", src.ID); err != nil {
		return err
	}
	if err := l.deleteMine(ctx, MessagesTable, "source_id", src.ID); err != nil {
		return err
	}
	if src.FileID != "" {
		if err := l.deleteFile(ctx, src.FileID); err != nil {
			return fmt.Errorf("deleting the document: %w", err)
		}
	}
	if src.CoverFileID != "" {
		if err := l.s.server.Storage.Delete(ctx, src.CoverFileID); err != nil && !errors.Is(notFound(err), ErrNotFound) {
			return fmt.Errorf("deleting the cover: %w", err)
		}
	}
	_, err = l.s.server.Table(SourcesTable).DeleteMatching(ctx, interlude.MatchingOptions{
		Filters: []interlude.Filter{
			{Column: "id", Op: interlude.OpEq, Value: id},
			{Column: "owner_id", Op: interlude.OpEq, Value: l.ID},
		},
		Expected: 1,
	})
	return err
}

// Source reads one of the learner's sources.
func (l *Learner) Source(ctx context.Context, id string) (*Source, error) {
	row, err := l.as.Table(SourcesTable).Get(ctx, id)
	if err != nil {
		return nil, notFound(err)
	}
	return sourceFrom(row), nil
}

// SaveCover stores a document's cover, a JPEG, and returns its file ID.
// The server stores it, so the learner reaches it through CoverURL, which
// checks the source is theirs.
func (l *Learner) SaveCover(ctx context.Context, jpeg []byte) (string, error) {
	obj, err := l.s.server.Storage.Upload(ctx, interlude.UploadInput{
		FileName:    "cover.jpg",
		ContentType: "image/jpeg",
		Body:        bytes.NewReader(jpeg),
	})
	if err != nil {
		return "", err
	}
	return obj.ID, nil
}

// CoverURL returns a short-lived link to a source's cover, or "" when it has
// none.
func (l *Learner) CoverURL(ctx context.Context, sourceID string) (string, error) {
	src, err := l.Source(ctx, sourceID)
	if err != nil || src.CoverFileID == "" {
		return "", err
	}
	obj, err := l.s.server.Storage.Get(ctx, src.CoverFileID)
	if errors.Is(notFound(err), ErrNotFound) {
		return "", nil
	}
	if err != nil {
		return "", err
	}
	return obj.DownloadURL, nil
}

// maxPassagesRead caps the passages one request reads: about two hundred
// pages' worth per subject, a few books' worth across all of them.
const (
	maxPassagesPerSubject = 1000
	maxPassagesRead       = 3000
	passagePage           = 1000
)

// Passages reads the passages of the learner's ready sources: one subject's,
// or (subjectID empty) every subject's.
func (l *Learner) Passages(ctx context.Context, subjectID string) ([]Passage, error) {
	var srcFilters []interlude.Filter
	if subjectID != "" {
		srcFilters = []interlude.Filter{{Column: "subject_id", Op: interlude.OpEq, Value: subjectID}}
	}
	srcRows, err := l.as.Table(SourcesTable).List(ctx, &interlude.ListOptions{
		Filters: append(srcFilters, interlude.Filter{Column: "ready", Op: interlude.OpEq, Value: true}),
		Limit:   500,
	})
	if err != nil || len(srcRows) == 0 {
		return nil, err
	}
	sources := map[string]*Source{}
	for _, r := range srcRows {
		s := sourceFrom(r)
		sources[s.ID] = s
	}

	limit := maxPassagesRead
	if subjectID != "" {
		limit = maxPassagesPerSubject
	}
	var out []Passage
	for offset := 0; offset < limit; offset += passagePage {
		page, err := l.as.Table(PassagesTable).Page(ctx, &interlude.ListOptions{
			Filters: srcFilters,
			OrderBy: "created_at",
			Order:   "DESC",
			Limit:   min(passagePage, limit-offset),
			Offset:  offset,
		})
		if err != nil {
			return nil, err
		}
		for _, r := range page.Rows {
			src, ok := sources[str(r["source_id"])]
			if !ok {
				continue // its source is still being written, or being deleted
			}
			out = append(out, Passage{
				Place: str(r["place"]), Text: str(r["text"]),
				SourceID: src.ID, SourceTitle: src.Title, SubjectID: src.SubjectID,
			})
		}
		if !page.HasMore {
			break
		}
	}
	return out, nil
}

// SourcePassages reads one source's passages in reading order, up to
// maxPassagesPerSubject, for questions about that source alone.
func (l *Learner) SourcePassages(ctx context.Context, src *Source) ([]Passage, error) {
	var out []Passage
	for offset := 0; offset < maxPassagesPerSubject; offset += passagePage {
		page, err := l.as.Table(PassagesTable).Page(ctx, &interlude.ListOptions{
			Filters: []interlude.Filter{{Column: "source_id", Op: interlude.OpEq, Value: src.ID}},
			OrderBy: "position",
			Order:   "ASC",
			Limit:   min(passagePage, maxPassagesPerSubject-offset),
			Offset:  offset,
		})
		if err != nil {
			return nil, err
		}
		for _, r := range page.Rows {
			out = append(out, Passage{
				Place: str(r["place"]), Text: str(r["text"]),
				SourceID: src.ID, SourceTitle: src.Title, SubjectID: src.SubjectID,
			})
		}
		if !page.HasMore {
			break
		}
	}
	return out, nil
}

// SourcesIn lists a subject's sources, for deleting the subject.
func (l *Learner) SourcesIn(ctx context.Context, subjectID string) ([]*Source, error) {
	rows, err := l.as.Table(SourcesTable).List(ctx, &interlude.ListOptions{
		Filters: []interlude.Filter{{Column: "subject_id", Op: interlude.OpEq, Value: subjectID}},
		Limit:   500,
	})
	if err != nil {
		return nil, err
	}
	out := make([]*Source, len(rows))
	for i, r := range rows {
		out[i] = sourceFrom(r)
	}
	return out, nil
}
