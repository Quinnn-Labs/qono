// Package generate turns a learner's notes into a study deck: a title, a
// short summary, flashcards and a multiple-choice quiz.
//
// Two generators implement it. Claude reads text and photos of pages and
// writes the deck with a language model. Offline needs no key and no network:
// it cuts definitions and key terms out of typed notes, so the app works end
// to end for anyone who clones it, and every deck records which one wrote it.
package generate

import (
	"context"
	"errors"
	"strings"
	"unicode/utf8"
)

// Bounds on what a deck holds. The model is asked to stay inside them and
// Normalize enforces them whatever it returns.
const (
	MinCards     = 1
	MaxCards     = 30
	MaxQuestions = 10
	maxTitle     = 80
	maxSubject   = 40
	maxSummary   = 1200
	maxFront     = 300
	maxBack      = 600
	maxChoice    = 200
	minChoices   = 2
	maxChoices   = 6
)

// ErrUnavailable means the generator cannot do this, such as reading a photo
// without an AI key.
var ErrUnavailable = errors.New("this needs the AI generator, which is not configured")

// ErrNothingToStudy means the notes held nothing a deck could be made from.
var ErrNothingToStudy = errors.New("could not find anything to study in these notes")

// Notes is what a learner gave to study from.
type Notes struct {
	// Text is typed or pasted notes. Empty when Image is set.
	Text string
	// Image is a photo of a page, with its media type (image/jpeg, ...).
	Image          []byte
	ImageMediaType string
	// Subject is the learner's optional hint, such as "Biology".
	Subject string
}

// Deck is a generated deck, before it is stored.
type Deck struct {
	Title     string     `json:"title"`
	Subject   string     `json:"subject"`
	Summary   string     `json:"summary"`
	Cards     []Card     `json:"cards"`
	Questions []Question `json:"questions"`
}

// Card is one flashcard.
type Card struct {
	Front string `json:"front"`
	Back  string `json:"back"`
}

// Question is one multiple-choice question.
type Question struct {
	Prompt      string   `json:"prompt"`
	Choices     []string `json:"choices"`
	AnswerIndex int      `json:"answer_index"`
	Explanation string   `json:"explanation"`
}

// Explanation asks for a card to be explained differently.
type Explanation struct {
	Front, Back  string
	DeckTitle    string
	DeckSummary  string
	LearnerAsked string // optional: what the learner found confusing
}

// Generator writes decks and explanations.
type Generator interface {
	// Name is recorded on every deck it writes: a model ID, or "offline".
	Name() string
	Deck(ctx context.Context, notes Notes) (*Deck, error)
	Explain(ctx context.Context, e Explanation) (string, error)
}

// Normalize trims every field, drops empty or malformed cards and questions,
// and caps the deck at its bounds. It returns ErrNothingToStudy if no card
// survives. Both generators' output passes through it, so the store never
// sees a deck the app cannot show.
func Normalize(d *Deck) (*Deck, error) {
	out := &Deck{
		Title:   clip(d.Title, maxTitle),
		Subject: clip(d.Subject, maxSubject),
		Summary: clip(d.Summary, maxSummary),
	}
	for _, c := range d.Cards {
		front, back := clip(c.Front, maxFront), clip(c.Back, maxBack)
		if front == "" || back == "" {
			continue
		}
		out.Cards = append(out.Cards, Card{Front: front, Back: back})
		if len(out.Cards) == MaxCards {
			break
		}
	}
	if len(out.Cards) < MinCards {
		return nil, ErrNothingToStudy
	}
	for _, q := range d.Questions {
		if nq, ok := normalizeQuestion(q); ok {
			out.Questions = append(out.Questions, nq)
			if len(out.Questions) == MaxQuestions {
				break
			}
		}
	}
	if out.Title == "" {
		out.Title = clip(out.Cards[0].Front, maxTitle)
	}
	return out, nil
}

func normalizeQuestion(q Question) (Question, bool) {
	prompt := clip(q.Prompt, maxFront)
	if prompt == "" || q.AnswerIndex < 0 || q.AnswerIndex >= len(q.Choices) {
		return Question{}, false
	}
	seen := make(map[string]bool, len(q.Choices))
	choices := make([]string, 0, len(q.Choices))
	answer := -1
	for i, c := range q.Choices {
		c = clip(c, maxChoice)
		key := strings.ToLower(c)
		if c == "" || seen[key] {
			if i == q.AnswerIndex {
				return Question{}, false
			}
			continue
		}
		seen[key] = true
		if i == q.AnswerIndex {
			answer = len(choices)
		}
		choices = append(choices, c)
	}
	if answer < 0 || len(choices) < minChoices || len(choices) > maxChoices {
		return Question{}, false
	}
	return Question{
		Prompt:      prompt,
		Choices:     choices,
		AnswerIndex: answer,
		Explanation: clip(q.Explanation, maxBack),
	}, true
}

// clip trims s and cuts it to at most n characters, on a word boundary when
// one is near.
func clip(s string, n int) string {
	s = strings.Join(strings.Fields(s), " ")
	if utf8.RuneCountInString(s) <= n {
		return s
	}
	r := []rune(s)[:n]
	cut := string(r)
	if i := strings.LastIndexByte(cut, ' '); i > n*3/4 {
		cut = cut[:i]
	}
	return strings.TrimRight(cut, " ,;:") + "…"
}
