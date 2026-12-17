package document

import (
	"archive/zip"
	"bytes"
	"errors"
	"image"
	"image/color"
	"image/jpeg"
	"image/png"
	"testing"
)

func decodeJPEG(t *testing.T, data []byte) image.Image {
	t.Helper()
	img, err := jpeg.Decode(bytes.NewReader(data))
	if err != nil {
		t.Fatalf("not a JPEG: %v", err)
	}
	return img
}

func TestPDFCoverIsTheFirstPage(t *testing.T) {
	data, err := Cover(PDF, pdfWith("Biology 101", "Chapter one"))
	if err != nil {
		t.Fatal(err)
	}
	img := decodeJPEG(t, data)
	b := img.Bounds()
	if b.Dx() != coverWidth || b.Dy() < coverWidth { // a portrait page
		t.Fatalf("cover is %v", b)
	}
	dark := false
	for y := 0; y < b.Dy()/4 && !dark; y++ {
		for x := 0; x < b.Dx(); x++ {
			if r, _, _, _ := img.At(x, y).RGBA(); r < 0x4000 {
				dark = true
				break
			}
		}
	}
	if !dark {
		t.Error("no text drawn at the top of the first page")
	}
}

func pptxWithThumbnail(t *testing.T, thumb []byte) []byte {
	t.Helper()
	var buf bytes.Buffer
	zw := zip.NewWriter(&buf)
	w, _ := zw.Create("docProps/thumbnail.png")
	w.Write(thumb)
	zw.Close()
	return buf.Bytes()
}

func TestPPTXCoverIsItsThumbnail(t *testing.T) {
	src := image.NewRGBA(image.Rect(0, 0, 256, 192))
	for i := range src.Pix {
		src.Pix[i] = 0xff
	}
	src.Set(10, 10, color.Black)
	var thumb bytes.Buffer
	png.Encode(&thumb, src)

	data, err := Cover(PPTX, pptxWithThumbnail(t, thumb.Bytes()))
	if err != nil {
		t.Fatal(err)
	}
	if b := decodeJPEG(t, data).Bounds(); b.Dx() != 256 || b.Dy() != 192 {
		t.Errorf("cover is %v; a small thumbnail keeps its size", b)
	}
	if _, err := Cover(PPTX, pptxWithThumbnail(t, []byte("not an image"))); !errors.Is(err, ErrNoCover) {
		t.Errorf("a bad thumbnail: err %v, want ErrNoCover", err)
	}
}
