package document

import (
	"archive/zip"
	"bytes"
	"errors"
	"fmt"
	"strings"
	"testing"
)

func TestPPTXSlidesInOrderWithNotes(t *testing.T) {
	data := pptx(t, map[string]string{
		"ppt/slides/slide2.xml":            slideXML("Mitosis", "Prophase: chromosomes condense.", "12"),
		"ppt/slides/slide10.xml":           slideXML("Summary"),
		"ppt/slides/slide1.xml":            slideXML("Cell division", "Why cells divide"),
		"ppt/slides/_rels/slide2.xml.rels": relsXML("../notesSlides/notesSlide7.xml"),
		"ppt/notesSlides/notesSlide7.xml":  slideXML("Mention the spindle.", "2"),
		"ppt/slides/slide3.xml":            slideXML(),
		"[Content_Types].xml":              "<Types/>",
	})
	got, err := Extract(PPTX, data)
	if err != nil {
		t.Fatal(err)
	}
	want := []Section{
		{Heading: "Cell division", Paragraphs: []string{"Why cells divide"}, Notes: []string{}},
		{Heading: "Mitosis", Paragraphs: []string{"Prophase: chromosomes condense."}, Notes: []string{"Mention the spindle."}},
		{Heading: "Summary", Paragraphs: []string{}, Notes: []string{}},
	}
	if fmt.Sprint(got) != fmt.Sprint(want) {
		t.Fatalf("sections\n got %v\nwant %v", got, want)
	}
	if title := Title(got, "bio.pptx"); title != "Cell division" {
		t.Fatalf("title %q", title)
	}
}

func TestPDFPagesBecomeParagraphs(t *testing.T) {
	data := pdfWith("Photosynthesis makes sugar.", "Light reactions happen in thylakoids.")
	got, err := Extract(PDF, data)
	if err != nil {
		t.Fatal(err)
	}
	if len(got) != 1 || got[0].Heading != "Page 1" || len(got[0].Paragraphs) == 0 {
		t.Fatalf("sections %#v", got)
	}
	all := strings.Join(got[0].Paragraphs, " ")
	for _, w := range []string{"Photosynthesis", "thylakoids"} {
		if !strings.Contains(all, w) {
			t.Fatalf("missing %q in %q", w, all)
		}
	}
	if title := Title(got, "lecture_3-notes.pdf"); title != "lecture 3 notes" {
		t.Fatalf("title %q", title)
	}
}

func TestPDFWithoutTextIsNoText(t *testing.T) {
	if _, err := Extract(PDF, pdfWith()); !errors.Is(err, ErrNoText) {
		t.Fatalf("err = %v, want ErrNoText", err)
	}
}

func TestDamagedFilesAreUnreadable(t *testing.T) {
	for _, ct := range Types {
		if _, err := Extract(ct, []byte("not a real file")); !errors.Is(err, ErrUnreadable) {
			t.Errorf("%s: err = %v, want ErrUnreadable", ct, err)
		}
	}
	if _, err := Extract("text/plain", nil); !errors.Is(err, ErrUnsupported) {
		t.Errorf("err = %v, want ErrUnsupported", err)
	}
}

func TestParagraphsSplitAtSentencesAndBlankLines(t *testing.T) {
	got := paragraphs("A line that\nwraps here.\nNext one\n\nAfter a gap")
	want := []string{"A line that wraps here.", "Next one", "After a gap"}
	if fmt.Sprint(got) != fmt.Sprint(want) {
		t.Fatalf("got %q want %q", got, want)
	}
}

func TestCapStopsAtTheLimit(t *testing.T) {
	in := []Section{
		{Heading: "a", Paragraphs: []string{strings.Repeat("x", 60), strings.Repeat("y", 60)}},
		{Heading: "b", Paragraphs: []string{"z"}},
	}
	got := capChars(in, 100)
	if len(got) != 1 || len(got[0].Paragraphs) != 1 {
		t.Fatalf("got %#v", got)
	}
}

// ---- Fixtures ----

func pptx(t *testing.T, parts map[string]string) []byte {
	t.Helper()
	var buf bytes.Buffer
	zw := zip.NewWriter(&buf)
	for name, body := range parts {
		w, err := zw.Create(name)
		if err != nil {
			t.Fatal(err)
		}
		if _, err := w.Write([]byte(body)); err != nil {
			t.Fatal(err)
		}
	}
	if err := zw.Close(); err != nil {
		t.Fatal(err)
	}
	return buf.Bytes()
}

func slideXML(paras ...string) string {
	var b strings.Builder
	b.WriteString(`<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"><p:cSld><p:spTree><p:sp><p:txBody>`)
	for _, p := range paras {
		// Split each paragraph over two runs, as PowerPoint does.
		half := len(p) / 2
		fmt.Fprintf(&b, `<a:p><a:r><a:t>%s</a:t></a:r><a:r><a:t>%s</a:t></a:r></a:p>`, p[:half], p[half:])
	}
	b.WriteString(`</p:txBody></p:sp></p:spTree></p:cSld></p:sld>`)
	return b.String()
}

func relsXML(notesTarget string) string {
	return `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
		`<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>` +
		`<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/notesSlide" Target="` + notesTarget + `"/>` +
		`</Relationships>`
}

// pdfWith builds a one-page PDF with each line drawn in Helvetica, with a
// correct cross-reference table.
func pdfWith(lines ...string) []byte {
	var content strings.Builder
	if len(lines) > 0 {
		content.WriteString("BT /F1 12 Tf 14 TL 72 720 Td\n")
		for _, l := range lines {
			fmt.Fprintf(&content, "(%s) Tj T*\n", l)
		}
		content.WriteString("ET")
	}
	objects := []string{
		"<< /Type /Catalog /Pages 2 0 R >>",
		"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
		"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
		fmt.Sprintf("<< /Length %d >>\nstream\n%s\nendstream", content.Len(), content.String()),
		"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
	}
	var b bytes.Buffer
	b.WriteString("%PDF-1.4\n")
	offsets := make([]int, len(objects))
	for i, o := range objects {
		offsets[i] = b.Len()
		fmt.Fprintf(&b, "%d 0 obj\n%s\nendobj\n", i+1, o)
	}
	xref := b.Len()
	fmt.Fprintf(&b, "xref\n0 %d\n0000000000 65535 f \n", len(objects)+1)
	for _, off := range offsets {
		fmt.Fprintf(&b, "%010d 00000 n \n", off)
	}
	fmt.Fprintf(&b, "trailer\n<< /Size %d /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF\n", len(objects)+1, xref)
	return b.Bytes()
}
