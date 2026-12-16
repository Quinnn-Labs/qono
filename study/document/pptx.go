package document

import (
	"archive/zip"
	"bytes"
	"encoding/xml"
	"fmt"
	"io"
	"path"
	"regexp"
	"slices"
	"strconv"
	"strings"
)

// A .pptx file is a zip of XML parts. Each slide is ppt/slides/slideN.xml;
// its words are <a:t> runs inside <a:p> paragraphs. A slide's speaker notes
// are a separate part, linked from the slide's relationships file.

var slideName = regexp.MustCompile(`^ppt/slides/slide(\d+)\.xml$`)

// maxPartBytes caps how much of one XML part is read, against zip bombs.
const maxPartBytes = 20 << 20

func extractPPTX(data []byte) (sections []Section, err error) {
	defer recovered(&err)
	zr, err := zip.NewReader(bytes.NewReader(data), int64(len(data)))
	if err != nil {
		return nil, fmt.Errorf("%w: %v", ErrUnreadable, err)
	}
	files := make(map[string]*zip.File, len(zr.File))
	type slide struct {
		n    int
		name string
	}
	var slides []slide
	for _, f := range zr.File {
		files[f.Name] = f
		if m := slideName.FindStringSubmatch(f.Name); m != nil {
			n, _ := strconv.Atoi(m[1])
			slides = append(slides, slide{n, f.Name})
		}
	}
	if len(slides) == 0 {
		return nil, fmt.Errorf("%w: no slides", ErrUnreadable)
	}
	slices.SortFunc(slides, func(a, b slide) int { return a.n - b.n })

	for _, s := range slides {
		paras, err := readParagraphs(files[s.name])
		if err != nil {
			return nil, err
		}
		sec := Section{Heading: fmt.Sprintf("Slide %d", s.n)}
		if len(paras) > 0 {
			sec.Heading, sec.Paragraphs = paras[0], paras[1:]
		}
		if notes := notesPart(files, s.name); notes != nil {
			if sec.Notes, err = readParagraphs(notes); err != nil {
				return nil, err
			}
		}
		sections = append(sections, sec)
	}
	return sections, nil
}

// notesPart finds a slide's speaker notes through its relationships, or nil.
func notesPart(files map[string]*zip.File, slidePath string) *zip.File {
	rels := files[path.Join(path.Dir(slidePath), "_rels", path.Base(slidePath)+".rels")]
	if rels == nil {
		return nil
	}
	rc, err := rels.Open()
	if err != nil {
		return nil
	}
	defer rc.Close()
	var doc struct {
		Rels []struct {
			Type   string `xml:"Type,attr"`
			Target string `xml:"Target,attr"`
		} `xml:"Relationship"`
	}
	if xml.NewDecoder(io.LimitReader(rc, maxPartBytes)).Decode(&doc) != nil {
		return nil
	}
	for _, r := range doc.Rels {
		if strings.HasSuffix(r.Type, "/notesSlide") {
			return files[path.Clean(path.Join(path.Dir(slidePath), r.Target))]
		}
	}
	return nil
}

// readParagraphs returns the text of each <a:p> in an XML part, in order.
func readParagraphs(f *zip.File) ([]string, error) {
	rc, err := f.Open()
	if err != nil {
		return nil, fmt.Errorf("%w: %v", ErrUnreadable, err)
	}
	defer rc.Close()
	dec := xml.NewDecoder(io.LimitReader(rc, maxPartBytes))
	var (
		out    []string
		cur    strings.Builder
		inText bool
	)
	for {
		tok, err := dec.Token()
		if err == io.EOF {
			return out, nil
		}
		if err != nil {
			return nil, fmt.Errorf("%w: %v", ErrUnreadable, err)
		}
		switch t := tok.(type) {
		case xml.StartElement:
			switch t.Name.Local {
			case "t":
				inText = true
			case "br":
				cur.WriteByte(' ')
			}
		case xml.EndElement:
			switch t.Name.Local {
			case "t":
				inText = false
			case "p":
				if s := tidy(cur.String()); s != "" {
					out = append(out, s)
				}
				cur.Reset()
			}
		case xml.CharData:
			if inText {
				cur.Write(t)
			}
		}
	}
}
