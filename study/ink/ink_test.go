package ink

import (
	"bytes"
	"image"
	"image/png"
	"testing"
)

func decode(t *testing.T, p Page) image.Image {
	t.Helper()
	data, err := PNG(p)
	if err != nil {
		t.Fatal(err)
	}
	img, err := png.Decode(bytes.NewReader(data))
	if err != nil {
		t.Fatal(err)
	}
	return img
}

func gray(img image.Image, x, y int) uint32 {
	r, _, _, _ := img.At(x, y).RGBA()
	return r >> 8
}

func TestPNGDrawsInkOnWhite(t *testing.T) {
	img := decode(t, Page{Width: 1000, Height: 1414, Strokes: []Stroke{
		{Tool: "pen", Color: "#111111", Width: 4.5, Points: []Point{{100, 100, 0.5}, {300, 100, 0.5}}},
	}})
	if b := img.Bounds(); b.Dx() != 900 || b.Dy() != 1273 {
		t.Fatalf("size %v, want 900x1273", b)
	}
	if g := gray(img, 180, 90); g > 40 {
		t.Errorf("on the stroke: gray %d, want dark", g)
	}
	if g := gray(img, 180, 400); g != 255 {
		t.Errorf("off the stroke: gray %d, want white", g)
	}
}

// A stroke that doubles back over itself must stay solid: shapes wound
// against each other would cancel out where they overlap.
func TestPNGOverlapsStaySolid(t *testing.T) {
	img := decode(t, Page{Width: 1000, Height: 1000, Strokes: []Stroke{
		{Tool: "pen", Color: "#000000", Width: 8, Points: []Point{{100, 500, 0}, {600, 500, 0}, {100, 505, 0}, {600, 495, 0}}},
	}})
	for x := 100; x <= 530; x += 10 {
		if g := gray(img, x, 450); g > 40 {
			t.Fatalf("hole at x=%d: gray %d", x, g)
		}
	}
}

func TestHighlighterIsTranslucentAndBadColourIsBlack(t *testing.T) {
	img := decode(t, Page{Width: 1000, Height: 1000, Strokes: []Stroke{
		{Tool: "highlighter", Color: "#000000", Width: 8, Points: []Point{{100, 100, 0}, {400, 100, 0}}},
		{Tool: "pen", Color: "not a colour", Width: 4, Points: []Point{{100, 600, 0}, {400, 600, 0}}},
	}})
	if g := gray(img, 200, 90); g < 120 || g > 220 {
		t.Errorf("highlighter: gray %d, want a mid tone", g)
	}
	if g := gray(img, 200, 540); g > 40 {
		t.Errorf("unreadable colour: gray %d, want black", g)
	}
}

func TestInked(t *testing.T) {
	if (Page{}).Inked() {
		t.Error("an empty page is not inked")
	}
}
