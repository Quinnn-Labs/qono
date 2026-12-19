package generate

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"regexp"
	"slices"
	"strconv"
	"strings"
)

// Effort is how hard a model should think. Models that have no such setting
// ignore it.
type Effort string

// The efforts Qono asks for.
const (
	EffortLow    Effort = "low"
	EffortMedium Effort = "medium"
)

// Request is one call to a language model.
type Request struct {
	System string
	Text   string
	Images []Image
	// Schema, when set, asks for a JSON object matching it.
	Schema    map[string]any
	MaxTokens int
	Effort    Effort
}

// Model is a language model Qono can call: Claude or any OpenAI-compatible
// server.
type Model interface {
	// Name is the model's ID, recorded on what it writes.
	Name() string
	// CanSee reports whether requests may carry images.
	CanSee() bool
	// Complete returns the model's reply as text.
	Complete(ctx context.Context, r Request) (string, error)
}

// ErrDeclined means the model declined the request.
var ErrDeclined = errors.New("the AI declined to work with these notes")

// AI is the Generator that uses a language model.
type AI struct {
	m Model
}

// NewAI returns a Generator backed by m.
func NewAI(m Model) *AI { return &AI{m: m} }

// Name implements Generator.
func (a *AI) Name() string { return a.m.Name() }

// CanSee implements Generator.
func (a *AI) CanSee() bool { return a.m.CanSee() }

// Deck implements Generator.
func (a *AI) Deck(ctx context.Context, notes Notes) (*Deck, error) {
	r := Request{System: deckSystem, Schema: deckSchema, MaxTokens: 32000, Effort: EffortMedium}
	var b strings.Builder
	if notes.Subject != "" {
		fmt.Fprintf(&b, "The learner says these notes are about: %s\n\n", notes.Subject)
	}
	if notes.Image != nil {
		if !a.m.CanSee() {
			return nil, ErrUnavailable
		}
		r.Images = []Image{*notes.Image}
		b.WriteString("Make a deck from the page in this photo.")
	} else {
		fmt.Fprintf(&b, "Make a deck from these notes.\n\n<notes>\n%s\n</notes>", notes.Text)
	}
	r.Text = b.String()

	text, err := a.m.Complete(ctx, r)
	if err != nil {
		return nil, err
	}
	var d Deck
	if err := json.Unmarshal([]byte(jsonObject(text)), &d); err != nil {
		return nil, fmt.Errorf("reading the generated deck: %w", err)
	}
	return Normalize(&d)
}

// Quiz implements Generator.
func (a *AI) Quiz(ctx context.Context, subject, notes string, refs []Source, n int) ([]Question, error) {
	n = max(1, min(n, MaxQuizQuestions))
	var b strings.Builder
	fmt.Fprintf(&b, "Write %d questions on the subject %q.\n\n", n, subject)
	if strings.TrimSpace(notes) != "" {
		fmt.Fprintf(&b, "<notes>\n%s\n</notes>\n\n", notes)
	}
	for _, r := range refs {
		fmt.Fprintf(&b, "<reference title=%q>\n%s\n</reference>\n\n", r.Title, r.Text)
	}
	text, err := a.m.Complete(ctx, Request{System: quizSystem, Schema: quizSchema, Text: b.String(), MaxTokens: 16000, Effort: EffortMedium})
	if err != nil {
		return nil, err
	}
	var out struct {
		Questions []Question `json:"questions"`
	}
	if err := json.Unmarshal([]byte(jsonObject(text)), &out); err != nil {
		return nil, fmt.Errorf("reading the generated quiz: %w", err)
	}
	return NormalizeQuiz(out.Questions, n)
}

// Explain implements Generator.
func (a *AI) Explain(ctx context.Context, e Explanation) (string, error) {
	var b strings.Builder
	fmt.Fprintf(&b, "<deck title=%q>\n%s\n</deck>\n\n<card>\nFront: %s\nBack: %s\n</card>", e.DeckTitle, e.DeckSummary, e.Front, e.Back)
	if e.LearnerAsked != "" {
		fmt.Fprintf(&b, "\n\nWhat the learner found confusing: %s", e.LearnerAsked)
	}
	text, err := a.m.Complete(ctx, Request{System: explainSystem, Text: b.String(), MaxTokens: 4000, Effort: EffortLow})
	return clean(text), err
}

// StudyGuide implements Generator.
func (a *AI) StudyGuide(ctx context.Context, title, text string, refs []Source) (string, error) {
	in := fmt.Sprintf("<note title=%q>\n%s\n</note>", title, text)
	for _, r := range refs {
		in += fmt.Sprintf("\n\n<reference title=%q>\n%s\n</reference>", r.Title, r.Text)
	}
	out, err := a.m.Complete(ctx, Request{System: guideSystem, Text: in, MaxTokens: 16000, Effort: EffortMedium})
	if err != nil {
		return "", err
	}
	out = clean(out)
	if out == "" {
		return "", ErrNothingToStudy
	}
	return out, nil
}

// Ask implements Generator.
func (a *AI) Ask(ctx context.Context, question string, sources []Source) (*Answer, error) {
	var b strings.Builder
	for i, s := range sources {
		fmt.Fprintf(&b, "<source n=\"%d\" title=%q>\n%s\n</source>\n\n", i+1, s.Title, s.Text)
	}
	if len(sources) == 0 {
		b.WriteString("(The learner has no notes on this yet.)\n\n")
	}
	fmt.Fprintf(&b, "Question: %s", question)
	text, err := a.m.Complete(ctx, Request{System: askSystem, Text: b.String(), MaxTokens: 8000, Effort: EffortLow})
	if err != nil {
		return nil, err
	}
	text = clean(text)
	return &Answer{Text: text, Sources: cited(text, sources)}, nil
}

// ReadHandwriting implements Generator.
func (a *AI) ReadHandwriting(ctx context.Context, pages []Image) (string, error) {
	if !a.m.CanSee() {
		return "", ErrUnavailable
	}
	if len(pages) == 0 {
		return "", nil
	}
	text, err := a.m.Complete(ctx, Request{
		System:    handwritingSystem,
		Text:      fmt.Sprintf("Transcribe these %d page(s).", len(pages)),
		Images:    pages,
		MaxTokens: 16000,
		Effort:    EffortLow,
	})
	return clean(text), err
}

var citation = regexp.MustCompile(`\[(\d{1,2})\]`)

// cited returns the IDs of the sources an answer cites, in order of first
// citation, ignoring numbers that name no source.
func cited(text string, sources []Source) []string {
	var ids []string
	for _, m := range citation.FindAllStringSubmatch(text, -1) {
		n, _ := strconv.Atoi(m[1])
		if n < 1 || n > len(sources) {
			continue
		}
		if id := sources[n-1].ID; !slices.Contains(ids, id) {
			ids = append(ids, id)
		}
	}
	return ids
}

var thinking = regexp.MustCompile(`(?s)<think>.*?</think>`)

// clean drops a reasoning model's <think> block, which some open models
// write into their reply, and trims the rest.
func clean(s string) string {
	return strings.TrimSpace(thinking.ReplaceAllString(s, ""))
}

// jsonObject finds the JSON object in a reply, for models that wrap it in a
// code fence or a sentence despite being asked not to.
func jsonObject(s string) string {
	s = clean(s)
	start, end := strings.IndexByte(s, '{'), strings.LastIndexByte(s, '}')
	if start < 0 || end < start {
		return s
	}
	return s[start : end+1]
}
