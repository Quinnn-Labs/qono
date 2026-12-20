// Package generate is Qono's AI: it turns a learner's notes into decks of
// flashcards and quizzes, summaries and study guides, answers questions from
// their notes, and reads handwriting and lectures into text.
//
// AI writes everything with a language model behind the Model interface:
// any OpenAI-compatible server (Ollama, vLLM, llama.cpp, Groq, Together,
// OpenRouter: open-weight models such as Llama, Qwen and Gemma) or Claude.
// Offline needs no model and no network: it cuts definitions out of typed
// notes and finds passages by keyword, so the app works end to end for
// anyone who clones it. Everything stored records which one wrote it.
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
	// MaxQuizQuestions bounds a quiz on a whole subject.
	MaxQuizQuestions = 20
	maxTitle         = 80
	maxSubject       = 40
	maxSummary       = 1200
	maxFront         = 300
	maxBack          = 600
	maxChoice        = 200
	minChoices       = 2
	maxChoices       = 6
)

// ErrUnavailable means the generator cannot do this, such as reading a photo
// without an AI key.
var ErrUnavailable = errors.New("this needs the AI generator, which is not configured")

// ErrNothingToStudy means the notes held nothing a deck could be made from.
var ErrNothingToStudy = errors.New("could not find anything to study in these notes")

// Image is a picture for a model to read: a page photo or a page of ink.
type Image struct {
	Bytes     []byte
	MediaType string // image/jpeg, image/png, image/webp or image/gif
}

// Notes is what a learner gave to study from.
type Notes struct {
	// Text is typed notes, or a note's text. Empty when Image is set.
	Text string
	// Image is a photo of a page.
	Image *Image
	// Subject is the learner's optional hint, such as "Biology".
	Subject string
}

// Source is one note, or one passage of an imported document, that a
// question may be answered from.
type Source struct {
	ID    string
	Title string
	Text  string
}

// Answer is a reply to a question about the learner's notes.
type Answer struct {
	Text string
	// Sources are the IDs of the notes the answer drew on, in order of use.
	Sources []string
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

// Generator is everything Qono asks of AI.
type Generator interface {
	// Name is recorded on everything it writes: a model ID, or "offline".
	Name() string
	// CanSee reports whether it reads images (photos, handwriting).
	CanSee() bool
	Deck(ctx context.Context, notes Notes) (*Deck, error)
	Explain(ctx context.Context, e Explanation) (string, error)
	// StudyGuide rewrites a note as a clear study guide, in Markdown. refs
	// are passages from the subject's documents, to fill gaps and clarify;
	// there may be none.
	StudyGuide(ctx context.Context, title, text string, refs []Source) (string, error)
	// Ask answers a question from the given notes only.
	Ask(ctx context.Context, question string, sources []Source) (*Answer, error)
	// ReadHandwriting turns pages of handwriting into text.
	ReadHandwriting(ctx context.Context, pages []Image) (string, error)
	// Quiz writes n multiple-choice questions on a subject, from the
	// learner's notes in it and passages of its resources (refs, maybe none).
	Quiz(ctx context.Context, subject, notes string, refs []Source, n int) ([]Question, error)
}

// NormalizeQuiz keeps the well-formed questions, at most n of them, and
// returns ErrNothingToStudy if none is left.
func NormalizeQuiz(qs []Question, n int) ([]Question, error) {
	out := make([]Question, 0, n)
	for _, q := range qs {
		if nq, ok := normalizeQuestion(q); ok {
			out = append(out, nq)
			if len(out) == n {
				break
			}
		}
	}
	if len(out) == 0 {
		return nil, ErrNothingToStudy
	}
	return out, nil
}

// Transcriber turns recorded speech into text.
type Transcriber interface {
	Transcribe(ctx context.Context, audio []byte, fileName string) (string, error)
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
