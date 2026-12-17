// Package ink draws a handwritten page's strokes to a PNG on the server, so
// the AI can read pages the app never sent (see the read-handwriting cron).
//
// It is the server's version of the app's pageToPNG (mobile/src/lib/ink.ts):
// white paper, no ruled lines, each stroke in its colour, highlighters
// translucent. It draws strokes at a steady width rather than with the app's
// pressure-shaped outlines: the page is for reading, not for show.
package ink

import (
	"bytes"
	"image"
	"image/color"
	"image/draw"
	"image/png"
	"math"
	"strconv"
	"strings"

	"golang.org/x/image/vector"
)

// Point is x, y and pen pressure, in page units, as the app stores it.
type Point [3]float64

// Stroke is one stroke, as the app stores it in note_pages.strokes.
type Stroke struct {
	Tool   string  `json:"tool"` // pen or highlighter
	Color  string  `json:"color"`
	Width  float64 `json:"width"`
	Points []Point `json:"points"`
}

// Page is a page's size and ink.
type Page struct {
	Width, Height int
	Strokes       []Stroke
}

// Inked reports whether the page has any ink worth reading.
func (p Page) Inked() bool {
	return len(p.Strokes) > 0
}

// Scale is how large pages are drawn, as in the app: a 1000-unit-wide page
// becomes a 900-pixel-wide image.
const Scale = 0.9

const highlighterAlpha = 0.32

// circleSteps is how many sides a round pen tip has.
const circleSteps = 16

// PNG draws the page at Scale and encodes it.
func PNG(p Page) ([]byte, error) {
	w := max(1, int(math.Round(float64(p.Width)*Scale)))
	h := max(1, int(math.Round(float64(p.Height)*Scale)))
	canvas := image.NewRGBA(image.Rect(0, 0, w, h))
	draw.Draw(canvas, canvas.Bounds(), image.White, image.Point{}, draw.Src)

	mask := image.NewAlpha(canvas.Bounds())
	r := vector.NewRasterizer(w, h)
	for _, s := range p.Strokes {
		if len(s.Points) == 0 {
			continue
		}
		r.Reset(w, h)
		r.DrawOp = draw.Src
		outline(r, s)
		clear(mask.Pix)
		r.Draw(mask, mask.Bounds(), image.Opaque, image.Point{})
		draw.DrawMask(canvas, canvas.Bounds(), image.NewUniform(paint(s)), image.Point{}, mask, image.Point{}, draw.Over)
	}

	var buf bytes.Buffer
	if err := png.Encode(&buf, canvas); err != nil {
		return nil, err
	}
	return buf.Bytes(), nil
}

// outline adds a stroke's shape to r: a round tip at every point and a band
// between each pair. Every shape winds the same way, because the rasterizer
// adds up overlapping shapes' coverage and caps it: shapes wound the other
// way would cut holes where the stroke crosses itself.
func outline(r *vector.Rasterizer, s Stroke) {
	// The app's sizes are diameters: twice the width for a pen, four times
	// for a highlighter.
	size := s.Width * 2
	if s.Tool == "highlighter" {
		size = s.Width * 4
	}
	rad := float32(math.Max(size, 1) / 2 * Scale)
	at := func(p Point) (float32, float32) { return float32(p[0] * Scale), float32(p[1] * Scale) }

	for i, p := range s.Points {
		x, y := at(p)
		circle(r, x, y, rad)
		if i == 0 {
			continue
		}
		x0, y0 := at(s.Points[i-1])
		dx, dy := x-x0, y-y0
		length := float32(math.Hypot(float64(dx), float64(dy)))
		if length == 0 {
			continue
		}
		// n is the band's half-width, at right angles to the segment.
		nx, ny := -dy/length*rad, dx/length*rad
		r.MoveTo(x0-nx, y0-ny)
		r.LineTo(x-nx, y-ny)
		r.LineTo(x+nx, y+ny)
		r.LineTo(x0+nx, y0+ny)
		r.ClosePath()
	}
}

// circle adds a round tip, wound the same way as outline's bands.
func circle(r *vector.Rasterizer, x, y, rad float32) {
	for i := 0; i <= circleSteps; i++ {
		a := 2 * math.Pi * float64(i) / circleSteps
		px, py := x+rad*float32(math.Cos(a)), y+rad*float32(math.Sin(a))
		if i == 0 {
			r.MoveTo(px, py)
		} else {
			r.LineTo(px, py)
		}
	}
	r.ClosePath()
}

// paint is a stroke's colour, translucent for a highlighter. A colour that
// cannot be read is drawn black, so the words still show.
func paint(s Stroke) color.NRGBA {
	c := color.NRGBA{A: 255}
	if hex := strings.TrimPrefix(s.Color, "#"); len(hex) == 6 {
		if v, err := strconv.ParseUint(hex, 16, 32); err == nil {
			c.R, c.G, c.B = uint8(v>>16), uint8(v>>8), uint8(v)
		}
	}
	if s.Tool == "highlighter" {
		c.A = uint8(math.Round(255 * highlighterAlpha))
	}
	return c
}
