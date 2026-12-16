package study

import (
	"testing"

	"encore.app/study/document"
)

func TestNoteBlocksLayOutSlides(t *testing.T) {
	blocks, text := noteBlocks([]document.Section{
		{Heading: "Mitosis", Paragraphs: []string{"Prophase"}, Notes: []string{"Mention the spindle."}},
		{Heading: "Page 2", Paragraphs: []string{"Anaphase"}},
	})
	kinds := ""
	for _, b := range blocks {
		kinds += b.Type + " "
		if len(b.ID) != 8 {
			t.Errorf("block ID %q", b.ID)
		}
	}
	if kinds != "h p quote p " {
		t.Fatalf("block kinds %q", kinds)
	}
	if want := "## Mitosis\nProphase\n> Mention the spindle.\nAnaphase"; text != want {
		t.Fatalf("text %q, want %q", text, want)
	}
}
