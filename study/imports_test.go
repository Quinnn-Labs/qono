package study

import (
	"strings"
	"testing"
	"unicode/utf8"

	"encore.app/study/document"
)

func TestPassagesJoinShortPagesAndSplitLongOnes(t *testing.T) {
	long := strings.Repeat("mitochondria make energy ", 200) // about 5,000 characters
	ps := passages([]document.Section{
		{Heading: "Page 1", Paragraphs: []string{"Cells are the unit of life."}},
		{Heading: "Page 2", Paragraphs: []string{"Membranes hold them together."}},
		{Heading: "Page 3", Paragraphs: []string{long}},
		{Heading: "Photosynthesis", Paragraphs: []string{"Light becomes sugar."}, Notes: []string{"Draw the leaf."}},
	})
	if len(ps) < 3 {
		t.Fatalf("got %d passages, want the long page split", len(ps))
	}
	if ps[0].Place != "Pages 1–2" || !strings.HasPrefix(ps[0].Text, "Cells are the unit of life.\nMembranes") {
		t.Errorf("first passage: %q %q", ps[0].Place, ps[0].Text[:40])
	}
	for _, p := range ps {
		if len(p.Text) > passageMax+1 {
			t.Errorf("passage of %d characters", len(p.Text))
		}
		if !utf8.ValidString(p.Text) {
			t.Error("a passage was cut inside a character")
		}
	}
	last := ps[len(ps)-1]
	if !strings.Contains(last.Text, "Photosynthesis\nLight becomes sugar.\nSpeaker notes: Draw the leaf.") {
		t.Errorf("last passage %q", last.Text)
	}
}

func TestSplitRunesKeepsCharactersWhole(t *testing.T) {
	for _, piece := range splitRunes(strings.Repeat("é", 50), 7) {
		if !utf8.ValidString(piece) || len(piece) > 7 {
			t.Fatalf("piece %q", piece)
		}
	}
}
