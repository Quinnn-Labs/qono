package generate

import (
	"context"
	"regexp"
	"slices"
	"strings"
	"unicode"
)

// Offline makes decks from typed notes without a language model. It looks
// for two things a learner's notes are full of:
//
//   - definitions, "Term: meaning" or "Term is/are/means/refers to meaning",
//     which become "What is Term?" cards; and
//   - other sentences, which become fill-in-the-blank cards on their longest
//     word.
//
// The quiz asks for each definition's term among others from the same notes.
// It cannot read photos or explain cards; those return ErrUnavailable.
type Offline struct{}

// Name implements Generator.
func (Offline) Name() string { return "offline" }

var (
	colonDef = regexp.MustCompile(`^([^:]{2,60}):\s+(.{3,})$`)
	verbDef  = regexp.MustCompile(`(?i)^(?:an?\s+|the\s+)?(.{2,60}?)\s+(is|are|means|refers to|is defined as)\s+(.{3,})$`)
	sentence = regexp.MustCompile(`[^.!?\n]+[.!?]?`)
	bullet   = regexp.MustCompile(`^\s*(?:[-*•]|\d+[.)])\s*`)
)

type definition struct{ term, meaning string }

// Deck implements Generator.
func (Offline) Deck(_ context.Context, notes Notes) (*Deck, error) {
	if len(notes.Image) > 0 {
		return nil, ErrUnavailable
	}
	var defs []definition
	var others []string
	title := ""
	for _, line := range strings.Split(notes.Text, "\n") {
		line = strings.TrimSpace(bullet.ReplaceAllString(line, ""))
		if line == "" {
			continue
		}
		if strings.HasPrefix(line, "#") {
			if title == "" {
				title = strings.TrimSpace(strings.TrimLeft(line, "#"))
			}
			continue
		}
		if m := colonDef.FindStringSubmatch(line); m != nil {
			defs = append(defs, definition{m[1], m[2]})
			continue
		}
		for _, s := range sentence.FindAllString(line, -1) {
			s = strings.TrimSpace(s)
			if m := verbDef.FindStringSubmatch(strings.TrimRight(s, ".!?")); m != nil && wordCount(m[1]) <= 6 {
				defs = append(defs, definition{m[1], m[3]})
			} else if wordCount(s) >= 5 {
				others = append(others, s)
			}
		}
	}

	d := &Deck{Title: title, Subject: notes.Subject}
	for _, def := range defs {
		d.Cards = append(d.Cards, Card{Front: "What is " + strings.TrimSpace(def.term) + "?", Back: capitalize(def.meaning)})
	}
	for _, s := range others {
		if c, ok := cloze(s); ok {
			d.Cards = append(d.Cards, c)
		}
	}
	d.Questions = termQuiz(defs)
	if len(defs) > 0 {
		d.Summary = "Key terms: " + strings.Join(terms(defs, 6), ", ") + "."
	}
	return Normalize(d)
}

// Explain implements Generator.
func (Offline) Explain(context.Context, Explanation) (string, error) {
	return "", ErrUnavailable
}

// cloze blanks the sentence's longest word.
func cloze(s string) (Card, bool) {
	words := strings.Fields(s)
	best := -1
	for i, w := range words {
		w = strings.TrimFunc(w, unicode.IsPunct)
		if len([]rune(w)) >= 5 && (best < 0 || len(w) > len(strings.TrimFunc(words[best], unicode.IsPunct))) {
			best = i
		}
	}
	if best < 0 {
		return Card{}, false
	}
	answer := strings.TrimFunc(words[best], unicode.IsPunct)
	blanked := slices.Clone(words)
	blanked[best] = strings.Replace(words[best], answer, "_____", 1)
	return Card{Front: "Fill in the blank: " + strings.Join(blanked, " "), Back: answer}, true
}

// termQuiz asks, for a definition, which term it defines, with three other
// terms from the notes as wrong choices. It needs at least four definitions.
func termQuiz(defs []definition) []Question {
	if len(defs) < 4 {
		return nil
	}
	var qs []Question
	for i, def := range defs {
		choices := []string{def.term}
		for j := 1; len(choices) < 4; j++ {
			choices = append(choices, defs[(i+j)%len(defs)].term)
		}
		// Rotate so the answer is not always first.
		k := i % 4
		choices = append(choices[len(choices)-k:], choices[:len(choices)-k]...)
		qs = append(qs, Question{
			Prompt:      "Which term matches: " + def.meaning,
			Choices:     choices,
			AnswerIndex: k,
			Explanation: def.term + " is " + def.meaning,
		})
	}
	return qs
}

func terms(defs []definition, n int) []string {
	out := make([]string, 0, n)
	for _, d := range defs[:min(n, len(defs))] {
		out = append(out, strings.TrimSpace(d.term))
	}
	return out
}

func wordCount(s string) int { return len(strings.Fields(s)) }

func capitalize(s string) string {
	s = strings.TrimSpace(s)
	if s == "" {
		return s
	}
	r := []rune(s)
	r[0] = unicode.ToUpper(r[0])
	return string(r)
}
