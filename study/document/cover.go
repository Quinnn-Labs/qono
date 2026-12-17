package document

import (
	"archive/zip"
	"bytes"
	"errors"
	"image"
	"image/jpeg"
	_ "image/png" // a .pptx thumbnail may be a PNG
	"io"
	"strings"
	"sync"
	"time"

	"github.com/klippa-app/go-pdfium"
	"github.com/klippa-app/go-pdfium/requests"
	"github.com/klippa-app/go-pdfium/webassembly"
	"golang.org/x/image/draw"
)

// The cover a document came with: a PDF's first page, or the thumbnail
// PowerPoint keeps inside a .pptx. Shown on the subject's shelf. Without
// one, the app draws a cover from the title.

// ErrNoCover means the file has no cover Qono can show.
var ErrNoCover = errors.New("document: no cover")

// coverWidth is a cover's width in pixels: sharp on a phone's shelf, small
// to store.
const coverWidth = 480

// Cover returns the document's cover as a JPEG.
func Cover(contentType string, data []byte) ([]byte, error) {
	var (
		img image.Image
		err error
	)
	switch contentType {
	case PDF:
		img, err = pdfCover(data)
	case PPTX:
		img, err = pptxCover(data)
	default:
		return nil, ErrUnsupported
	}
	if err != nil {
		return nil, err
	}
	return encodeCover(img)
}

// pptxCover reads docProps/thumbnail.jpeg (or .png), which PowerPoint and
// Keynote write when saving: a picture of the first slide.
func pptxCover(data []byte) (image.Image, error) {
	zr, err := zip.NewReader(bytes.NewReader(data), int64(len(data)))
	if err != nil {
		return nil, ErrUnreadable
	}
	for _, f := range zr.File {
		name := strings.ToLower(f.Name)
		if !strings.HasPrefix(name, "docprops/thumbnail.") || f.UncompressedSize64 > 10<<20 {
			continue
		}
		r, err := f.Open()
		if err != nil {
			return nil, ErrNoCover
		}
		img, _, err := image.Decode(io.LimitReader(r, 10<<20))
		r.Close()
		if err != nil {
			// .wmf and .emf thumbnails are not pictures Go can read.
			return nil, ErrNoCover
		}
		return img, nil
	}
	return nil, ErrNoCover
}

// PDFium, compiled to WebAssembly, draws PDF pages. Starting it compiles the
// module, which takes seconds, so it starts once, on first use or from
// WarmUp.
var (
	pdfiumOnce sync.Once
	pdfiumPool pdfium.Pool
	pdfiumErr  error
)

func pdfiumInstance() (pdfium.Pdfium, error) {
	pdfiumOnce.Do(func() {
		pdfiumPool, pdfiumErr = webassembly.Init(webassembly.Config{MinIdle: 1, MaxIdle: 2, MaxTotal: 2})
	})
	if pdfiumErr != nil {
		return nil, pdfiumErr
	}
	return pdfiumPool.GetInstance(time.Minute)
}

// WarmUp starts PDFium ahead of the first cover. Safe to call more than
// once, and from a goroutine.
func WarmUp() error {
	inst, err := pdfiumInstance()
	if err != nil {
		return err
	}
	return inst.Close()
}

func pdfCover(data []byte) (image.Image, error) {
	inst, err := pdfiumInstance()
	if err != nil {
		return nil, err
	}
	defer inst.Close()
	doc, err := inst.OpenDocument(&requests.OpenDocument{File: &data})
	if err != nil {
		return nil, ErrUnreadable
	}
	defer inst.FPDF_CloseDocument(&requests.FPDF_CloseDocument{Document: doc.Document})
	page := requests.Page{ByIndex: &requests.PageByIndex{Document: doc.Document, Index: 0}}
	res, err := inst.RenderPageInPixels(&requests.RenderPageInPixels{Page: page, Width: coverWidth, Height: coverWidth * 3})
	if err != nil {
		return nil, ErrNoCover
	}
	defer res.Cleanup()
	// The render's memory belongs to PDFium until Cleanup: copy it out.
	src := res.Result.Image
	out := image.NewRGBA(src.Bounds())
	draw.Draw(out, out.Bounds(), src, src.Bounds().Min, draw.Src)
	return out, nil
}

// encodeCover scales a cover to coverWidth on white and encodes it.
func encodeCover(img image.Image) ([]byte, error) {
	b := img.Bounds()
	if b.Dx() == 0 || b.Dy() == 0 {
		return nil, ErrNoCover
	}
	w := min(coverWidth, b.Dx())
	h := b.Dy() * w / b.Dx()
	out := image.NewRGBA(image.Rect(0, 0, w, h))
	draw.Draw(out, out.Bounds(), image.White, image.Point{}, draw.Src)
	draw.CatmullRom.Scale(out, out.Bounds(), img, b, draw.Over, nil)
	var buf bytes.Buffer
	if err := jpeg.Encode(&buf, out, &jpeg.Options{Quality: 82}); err != nil {
		return nil, err
	}
	return buf.Bytes(), nil
}
