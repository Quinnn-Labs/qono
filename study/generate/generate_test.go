package generate

import (
	"context"
	"errors"
	"strings"
	"testing"
)

const photosynthesis = `# Photosynthesis

- Photosynthesis is the process plants use to turn light into chemical energy.
- Chlorophyll: the green pigment that absorbs light
- Stomata are small pores on leaves that let gases in and out.
- Glucose: the sugar made during photosynthesis
The light-dependent reactions take place in the thylakoid membranes.
Oxygen is released as a byproduct.`

func TestOfflineFindsDefinitionsAndBlanks(t *testing.T) {
	d, err := Offline{}.Deck(context.Background(), Notes{Text: photosynthesis, Subject: "Biology"})
	if err != nil {
		t.Fatal(err)
	}
	if d.Title != "Photosynthesis" || d.Subject != "Biology" {
		t.Errorf("title/subject = %q/%q", d.Title, d.Subject)
	}
	fronts := map[string]string{}
	for _, c := range d.Cards {
		fronts[c.Front] = c.Back
	}
	for front, back := range map[string]string{
		"What is Chlorophyll?": "The green pigment that absorbs light",
		"What is Stomata?":     "Small pores on leaves that let gases in and out",
		"What is Oxygen?":      "Released as a byproduct",
	} {
		if fronts[front] != back {
			t.Errorf("card %q = %q, want %q", front, fronts[front], back)
		}
	}
	var blank bool
	for front, back := range fronts {
		if strings.HasPrefix(front, "Fill in the blank:") && back == "light-dependent" {
			blank = true
		}
	}
	if !blank {
		t.Errorf("no fill-in-the-blank card for the thylakoid sentence: %v", fronts)
	}
	if len(d.Questions) < 4 {
		t.Fatalf("questions = %d, want one per definition", len(d.Questions))
	}
	for _, q := range d.Questions {
		if len(q.Choices) != 4 || !strings.Contains(q.Explanation, q.Choices[q.AnswerIndex]) {
			t.Errorf("bad question %+v", q)
		}
	}
}

func TestOfflineCannotReadPhotosOrExplain(t *testing.T) {
	if _, err := (Offline{}).Deck(context.Background(), Notes{Image: &Image{Bytes: []byte{1}, MediaType: "image/png"}}); !errors.Is(err, ErrUnavailable) {
		t.Errorf("photo: err = %v", err)
	}
	if _, err := (Offline{}).Explain(context.Background(), Explanation{}); !errors.Is(err, ErrUnavailable) {
		t.Errorf("explain: err = %v", err)
	}
}

func TestOfflineWithNothingToStudy(t *testing.T) {
	if _, err := (Offline{}).Deck(context.Background(), Notes{Text: "hi\n\nok"}); !errors.Is(err, ErrNothingToStudy) {
		t.Errorf("err = %v", err)
	}
}

func TestNormalizeDropsBadCardsAndQuestions(t *testing.T) {
	d, err := Normalize(&Deck{
		Title: "  Cells  ",
		Cards: []Card{{Front: " ", Back: "x"}, {Front: "What is a cell?", Back: "  The   unit of life "}},
		Questions: []Question{
			{Prompt: "ok", Choices: []string{"a", "b", "c"}, AnswerIndex: 1},
			{Prompt: "out of range", Choices: []string{"a", "b"}, AnswerIndex: 2},
			{Prompt: "answer blank", Choices: []string{"a", " "}, AnswerIndex: 1},
			{Prompt: "duplicates", Choices: []string{"x", "a", "A", "b"}, AnswerIndex: 3},
			{Prompt: "one choice", Choices: []string{"a", "a"}, AnswerIndex: 0},
		},
	})
	if err != nil {
		t.Fatal(err)
	}
	if d.Title != "Cells" || len(d.Cards) != 1 || d.Cards[0].Back != "The unit of life" {
		t.Errorf("deck = %+v", d)
	}
	if len(d.Questions) != 2 {
		t.Fatalf("questions = %+v", d.Questions)
	}
	dup := d.Questions[1]
	if len(dup.Choices) != 3 || dup.Choices[dup.AnswerIndex] != "b" {
		t.Errorf("duplicate choices not merged with the answer kept: %+v", dup)
	}
}

func TestNormalizeCapsCardsAndClipsText(t *testing.T) {
	d := &Deck{}
	for range MaxCards + 5 {
		d.Cards = append(d.Cards, Card{Front: strings.Repeat("word ", 200), Back: "b"})
	}
	got, err := Normalize(d)
	if err != nil {
		t.Fatal(err)
	}
	if len(got.Cards) != MaxCards {
		t.Errorf("cards = %d, want %d", len(got.Cards), MaxCards)
	}
	if n := len([]rune(got.Cards[0].Front)); n > maxFront+1 || !strings.HasSuffix(got.Cards[0].Front, "…") {
		t.Errorf("front not clipped: %d runes", n)
	}
	if got.Title == "" {
		t.Error("an untitled deck should take its first card's front as a title")
	}
}

func TestNormalizeWithNoCards(t *testing.T) {
	if _, err := Normalize(&Deck{Title: "x"}); !errors.Is(err, ErrNothingToStudy) {
		t.Errorf("err = %v", err)
	}
}
