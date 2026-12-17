package study

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"unicode/utf8"

	"encore.dev/beta/errs"
	"encore.dev/rlog"

	"encore.app/study/document"
	"encore.app/study/store"
)

// ImportDocument adds a PDF or PowerPoint deck the learner uploaded to a
// subject as a textbook. The file is kept, for the learner to read in the
// app; its cover (a PDF's first page, or the picture PowerPoint keeps of the
// first slide) is stored for the subject's shelf; and its text, in passages,
// is what the AI reads when the learner asks questions or makes study
// guides in that subject. It needs no AI and counts against no limit.
//
//encore:api auth method=POST path=/imports
func (s *Service) ImportDocument(ctx context.Context, p *ImportDocumentParams) (*ImportedSource, error) {
	l := s.learner()
	subjectID := strings.TrimSpace(p.SubjectID)
	switch ok, err := l.HasSubject(ctx, subjectID); {
	case err != nil:
		return nil, internal("reading the subject", err)
	case !ok:
		return nil, &errs.Error{Code: errs.NotFound, Message: "that subject is gone; choose another"}
	}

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

	// A book without its cover still works: the app draws one.
	var coverID string
	if jpeg, err := document.Cover(file.ContentType, file.Bytes); err == nil {
		if coverID, err = l.SaveCover(ctx, jpeg); err != nil {
			rlog.Warn("saving a document's cover", "err", err)
		}
	} else if !errors.Is(err, document.ErrNoCover) {
		rlog.Warn("drawing a document's cover", "err", err)
	}

	title := document.Title(sections, file.Name)
	kind := store.SourcePDF
	if file.ContentType == document.PPTX {
		kind = store.SourceSlides
	}
	src, err := l.AddSource(ctx, store.NewSource{
		SubjectID:   subjectID,
		Title:       title,
		FileName:    file.Name,
		Kind:        kind,
		Sections:    len(sections),
		Passages:    passages(sections),
		FileID:      fileID,
		CoverFileID: coverID,
	})
	if err != nil {
		return nil, internal("saving the document", err)
	}
	return &ImportedSource{ID: src.ID, Title: title, Sections: len(sections)}, nil
}

// SourceCover returns a short-lived link to a textbook's cover. URL is empty
// when it came with none.
//
//encore:api auth method=GET path=/sources/:id/cover
func (s *Service) SourceCover(ctx context.Context, id string) (*CoverLink, error) {
	url, err := s.learner().CoverURL(ctx, id)
	if errors.Is(err, store.ErrNotFound) {
		return nil, &errs.Error{Code: errs.NotFound, Message: "no such document"}
	}
	if err != nil {
		return nil, internal("reading the cover", err)
	}
	return &CoverLink{URL: url}, nil
}

// DeleteSource removes a document from its subject's knowledge base.
//
//encore:api auth method=DELETE path=/sources/:id
func (s *Service) DeleteSource(ctx context.Context, id string) error {
	err := s.learner().DeleteSource(ctx, id)
	if errors.Is(err, store.ErrNotFound) {
		return &errs.Error{Code: errs.NotFound, Message: "no such document"}
	}
	if err != nil {
		return internal("deleting the document", err)
	}
	return nil
}

// ClearSubjectSources removes every document from a subject's knowledge
// base. The app calls it before deleting the subject.
//
//encore:api auth method=DELETE path=/subjects/:id/sources
func (s *Service) ClearSubjectSources(ctx context.Context, id string) error {
	l := s.learner()
	sources, err := l.SourcesIn(ctx, id)
	if err != nil {
		return internal("reading the subject's documents", err)
	}
	for _, src := range sources {
		if err := l.DeleteSource(ctx, src.ID); err != nil && !errors.Is(err, store.ErrNotFound) {
			return internal("deleting a document", err)
		}
	}
	return nil
}

// Passage sizes, in characters. A passage is about a page: long enough to
// hold an idea, short enough that a question reads only the parts it needs.
const (
	passageTarget = 1500
	passageMax    = 3000
)

// passages cuts a document's sections into passages: short pages or slides
// are joined, long ones split at paragraphs.
func passages(sections []document.Section) []store.Passage {
	var (
		out    []store.Passage
		cur    []string
		size   int
		labels []string
	)
	flush := func() {
		if len(cur) > 0 {
			out = append(out, store.Passage{Place: place(labels), Text: strings.Join(cur, "\n")})
		}
		cur, size, labels = nil, 0, nil
	}
	add := func(label, text string) {
		if size > 0 && size+len(text) > passageMax {
			flush()
		}
		cur = append(cur, text)
		size += len(text) + 1
		if len(labels) == 0 || labels[len(labels)-1] != label {
			labels = append(labels, label)
		}
		if size >= passageTarget {
			flush()
		}
	}
	for i, sec := range sections {
		label := strings.TrimSpace(sec.Heading)
		if label == "" {
			label = fmt.Sprintf("Part %d", i+1)
		}
		var paras []string
		if !isPageLabel(label) {
			paras = append(paras, label)
		}
		paras = append(paras, sec.Paragraphs...)
		for _, n := range sec.Notes {
			paras = append(paras, "Speaker notes: "+n)
		}
		for _, para := range paras {
			for _, piece := range splitRunes(strings.TrimSpace(para), passageMax) {
				if piece != "" {
					add(label, piece)
				}
			}
		}
	}
	flush()
	return out
}

// place names where a passage is: "Page 3", "Pages 3–5", or the first
// slide's title.
func place(labels []string) string {
	if len(labels) == 0 {
		return ""
	}
	first, last := labels[0], labels[len(labels)-1]
	if len(labels) > 1 && isPageLabel(first) && isPageLabel(last) {
		kind, from, _ := strings.Cut(first, " ")
		_, to, _ := strings.Cut(last, " ")
		return fmt.Sprintf("%ss %s–%s", kind, from, to)
	}
	return first
}

func isPageLabel(s string) bool {
	return strings.HasPrefix(s, "Page ") || strings.HasPrefix(s, "Slide ")
}

// splitRunes cuts s into pieces of at most n bytes, at rune boundaries,
// preferring the last space.
func splitRunes(s string, n int) []string {
	var out []string
	for len(s) > n {
		cut := n
		for cut > 0 && !utf8.RuneStart(s[cut]) {
			cut--
		}
		if sp := strings.LastIndexByte(s[:cut], ' '); sp > n/2 {
			cut = sp
		}
		out = append(out, strings.TrimSpace(s[:cut]))
		s = s[cut:]
	}
	return append(out, s)
}
