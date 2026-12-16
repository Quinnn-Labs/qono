// Package document pulls the words out of files a learner imports: PDFs
// (handouts, papers, slides saved as PDF) and PowerPoint decks. The words
// become a typed note, which the AI then studies like any other.
//
// It reads text only. A scanned PDF is pictures of pages with no text in
// it; Extract reports ErrNoText for one, and the app suggests photographing
// the pages instead, which the vision model can read.
package document

import (
	"errors"
	"fmt"
	"strings"
	"unicode"
)

// Content types Qono imports.
const (
	PDF  = "application/pdf"
	PPTX = "application/vnd.openxmlformats-officedocument.presentationml.presentation"
)

// Types is every content type Extract reads.
var Types = []string{PDF, PPTX}

// MaxBytes is the largest file Qono imports.
const MaxBytes = 25 << 20

// maxChars caps the words kept from one file, so a 400-page book becomes a
// note the editor can still open and the AI can still read in parts.
const maxChars = 200_000

// ErrNoText means the file has no text to read: a scanned PDF, or slides
// that are only pictures.
var ErrNoText = errors.New("document: no text in the file")

// ErrUnreadable means the file is damaged, encrypted, or not what its type
// says.
var ErrUnreadable = errors.New("document: the file could not be read")

// ErrUnsupported means Qono does not import this type of file.
var ErrUnsupported = errors.New("document: unsupported file type")

// Section is one page or slide: an optional heading, then paragraphs.
// Notes are a slide's speaker notes, kept apart so the note can show them
// as such.
type Section struct {
	Heading    string
	Paragraphs []string
	Notes      []string
}

// Extract reads the sections of a PDF or PowerPoint file. Empty pages and
// slides are dropped. The text is capped at about 200,000 characters.
func Extract(contentType string, data []byte) ([]Section, error) {
	var (
		sections []Section
		err      error
	)
	switch contentType {
	case PDF:
		sections, err = extractPDF(data)
	case PPTX:
		sections, err = extractPPTX(data)
	default:
		return nil, ErrUnsupported
	}
	if err != nil {
		return nil, err
	}
	sections = capChars(dropEmpty(sections), maxChars)
	if len(sections) == 0 {
		return nil, ErrNoText
	}
	return sections, nil
}

// Title is a title for a note made from the sections: the first heading,
// else the file's name without its extension.
func Title(sections []Section, fileName string) string {
	for _, s := range sections {
		if h := strings.TrimSpace(s.Heading); h != "" && !isPageLabel(h) {
			return clip(h, 120)
		}
	}
	name := strings.TrimSpace(fileName)
	if i := strings.LastIndex(name, "."); i > 0 {
		name = name[:i]
	}
	return clip(strings.NewReplacer("_", " ", "-", " ").Replace(name), 120)
}

func isPageLabel(s string) bool {
	return strings.HasPrefix(s, "Page ") || strings.HasPrefix(s, "Slide ")
}

func dropEmpty(in []Section) []Section {
	out := in[:0]
	for _, s := range in {
		s.Paragraphs = nonBlank(s.Paragraphs)
		s.Notes = nonBlank(s.Notes)
		if len(s.Paragraphs) > 0 || len(s.Notes) > 0 || (s.Heading != "" && !isPageLabel(s.Heading)) {
			out = append(out, s)
		}
	}
	return out
}

func nonBlank(in []string) []string {
	out := make([]string, 0, len(in))
	for _, p := range in {
		p = tidy(p)
		if p != "" {
			out = append(out, p)
		}
	}
	return out
}

// tidy collapses runs of spaces and trims a paragraph. A paragraph of only
// digits is a page or slide number, not words, and is dropped.
func tidy(s string) string {
	s = strings.Join(strings.Fields(s), " ")
	if strings.IndexFunc(s, func(r rune) bool { return !unicode.IsDigit(r) }) < 0 {
		return ""
	}
	return s
}

func capChars(in []Section, limit int) []Section {
	used := 0
	for i, s := range in {
		used += len(s.Heading)
		for j, p := range s.Paragraphs {
			used += len(p)
			if used > limit {
				s.Paragraphs = s.Paragraphs[:j]
				s.Notes = nil
				in[i] = s
				return in[:i+1]
			}
		}
		for _, n := range s.Notes {
			used += len(n)
		}
		if used > limit {
			return in[:i+1]
		}
	}
	return in
}

func clip(s string, n int) string {
	r := []rune(s)
	if len(r) <= n {
		return s
	}
	return strings.TrimSpace(string(r[:n-1])) + "…"
}

// recovered turns a panic in a third-party parser into ErrUnreadable: a
// damaged upload must fail one request, not the server.
func recovered(err *error) {
	if r := recover(); r != nil {
		*err = fmt.Errorf("%w: %v", ErrUnreadable, r)
	}
}
