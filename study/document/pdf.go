package document

import (
	"bytes"
	"fmt"
	"strings"

	"github.com/ledongthuc/pdf"
)

// extractPDF reads each page's text, a section per page. Lines are joined
// into paragraphs at blank lines, and a line that ends a sentence also ends
// its paragraph, since PDFs often keep no blank lines at all.
func extractPDF(data []byte) (sections []Section, err error) {
	defer recovered(&err)
	r, err := pdf.NewReader(bytes.NewReader(data), int64(len(data)))
	if err != nil {
		return nil, fmt.Errorf("%w: %v", ErrUnreadable, err)
	}
	for i := 1; i <= r.NumPage(); i++ {
		page := r.Page(i)
		if page.V.IsNull() {
			continue
		}
		text, err := page.GetPlainText(nil)
		if err != nil {
			continue // one bad page should not lose the rest
		}
		sections = append(sections, Section{
			Heading:    fmt.Sprintf("Page %d", i),
			Paragraphs: paragraphs(text),
		})
	}
	return sections, nil
}

// paragraphs splits a page's text into paragraphs.
func paragraphs(text string) []string {
	var (
		out   []string
		cur   []string
		flush = func() {
			if len(cur) > 0 {
				out = append(out, strings.Join(cur, " "))
				cur = nil
			}
		}
	)
	for _, line := range strings.Split(text, "\n") {
		line = strings.TrimSpace(line)
		if line == "" {
			flush()
			continue
		}
		cur = append(cur, line)
		if endsSentence(line) {
			flush()
		}
	}
	flush()
	return out
}

func endsSentence(line string) bool {
	switch line[len(line)-1] {
	case '.', '?', '!', ':':
		return true
	}
	return false
}
