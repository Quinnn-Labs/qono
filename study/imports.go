package study

import (
	"context"
	"crypto/rand"
	"errors"
	"strings"

	"encore.dev/beta/errs"
	"encore.dev/rlog"

	"encore.app/study/document"
	"encore.app/study/store"
)

// ImportDocument turns a PDF or PowerPoint deck the learner uploaded into a
// typed note: each slide's title becomes a heading, its text paragraphs, and
// its speaker notes quotes. It reads the file's text only, so it needs no AI
// and counts against no limit. The upload is deleted once the note is made;
// the note is what Qono keeps.
//
//encore:api auth method=POST path=/imports
func (s *Service) ImportDocument(ctx context.Context, p *ImportDocumentParams) (*ImportedNote, error) {
	l := s.learner()
	fileID := strings.TrimSpace(p.FileID)
	file, err := l.Document(ctx, fileID)
	switch {
	case errors.Is(err, store.ErrNotFound):
		return nil, &errs.Error{Code: errs.NotFound, Message: "that file is gone; choose it again"}
	case errors.Is(err, store.ErrNotADocument):
		return nil, invalid("Qono imports PDFs and PowerPoint slides (.pptx) up to 25 MB")
	case err != nil:
		return nil, internal("fetching the file", err)
	}

	sections, err := document.Extract(file.ContentType, file.Bytes)
	switch {
	case errors.Is(err, document.ErrNoText):
		return nil, invalid("this file has no text in it, so it may be scanned pages. Photograph the pages instead and Qono will read them")
	case errors.Is(err, document.ErrUnreadable):
		return nil, invalid("Qono couldn't read this file. It may be damaged or password-protected")
	case err != nil:
		return nil, internal("reading the file", err)
	}

	blocks, text := noteBlocks(sections)
	note, err := l.CreateNote(ctx, store.NewNote{
		Title:     document.Title(sections, file.Name),
		Blocks:    blocks,
		Text:      text,
		TextBy:    "learner",
		SubjectID: strings.TrimSpace(p.SubjectID),
	})
	if err != nil {
		return nil, internal("saving the note", err)
	}
	if err := l.DeleteFile(ctx, fileID); err != nil {
		// The note is made; a leftover upload only costs the learner storage.
		rlog.Warn("deleting an imported file", "file", fileID, "err", err)
	}
	return &ImportedNote{ID: note.ID, Title: note.Title, Sections: len(sections)}, nil
}

// noteBlocks lays sections out as a typed note's blocks, and the same words
// as the plain text the app derives from blocks (see blocksToText in the
// app): "## " before a heading, "> " before a quote.
func noteBlocks(sections []document.Section) ([]store.Block, string) {
	var (
		blocks []store.Block
		lines  []string
	)
	add := func(kind, text string) {
		blocks = append(blocks, store.Block{ID: blockID(), Type: kind, Text: text})
		switch kind {
		case "h":
			lines = append(lines, "## "+text)
		case "quote":
			lines = append(lines, "> "+text)
		default:
			lines = append(lines, text)
		}
	}
	for _, sec := range sections {
		// Page labels ("Page 3") only number a PDF's pages; they are not
		// words to study.
		if h := sec.Heading; h != "" && !strings.HasPrefix(h, "Page ") {
			add("h", h)
		}
		for _, para := range sec.Paragraphs {
			add("p", para)
		}
		for _, n := range sec.Notes {
			add("quote", n)
		}
	}
	if len(blocks) == 0 {
		add("p", "")
	}
	return blocks, strings.Join(lines, "\n")
}

// blockID is a block's ID: eight base-36 characters, as the app makes them.
func blockID() string {
	const digits = "0123456789abcdefghijklmnopqrstuvwxyz"
	b := make([]byte, 8)
	_, _ = rand.Read(b)
	for i := range b {
		b[i] = digits[int(b[i])%len(digits)]
	}
	return string(b)
}
