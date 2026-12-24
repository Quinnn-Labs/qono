package study

import (
	"strings"
	"time"
	"unicode/utf8"

	"encore.dev/beta/errs"

	"encore.app/study/store"
)

// Limits on what a learner sends.
const (
	minNotesChars = 40
	maxNotesChars = 40_000
	maxSubject    = 40
	maxConfusion  = 300
	maxQuestion   = 1000
	maxInkPages   = 12
	maxPageBytes  = 4 << 20
)

// CreateDeckParams is typed notes, a page photo, or one of the learner's
// notes: exactly one of them.
type CreateDeckParams struct {
	// NoteID is one of the learner's notes.
	NoteID string `json:"note_id"`
	// Notes is typed or pasted notes.
	Notes string `json:"notes"`
	// PhotoID is the storage ID of a page photo the learner uploaded with
	// the Interlude SDK.
	PhotoID string `json:"photo_id"`
	// Subject is an optional hint, such as "Biology".
	Subject string `json:"subject"`
	// SubjectID files the deck under one of the learner's subjects. A deck
	// made from a note is filed under the note's subject when this is empty.
	SubjectID string `json:"subject_id,omitempty"`
}

// Validate runs before CreateDeck.
func (p *CreateDeckParams) Validate() error {
	notes, photo, note := strings.TrimSpace(p.Notes), strings.TrimSpace(p.PhotoID), strings.TrimSpace(p.NoteID)
	given := 0
	for _, v := range []string{notes, photo, note} {
		if v != "" {
			given++
		}
	}
	switch {
	case given == 0:
		return invalid("add some notes or a photo of a page")
	case given > 1:
		return invalid("send one of notes, a photo or a note, not several")
	case notes != "" && utf8.RuneCountInString(notes) < minNotesChars:
		return invalid("add a little more to your notes: a sentence or two at least")
	case utf8.RuneCountInString(notes) > maxNotesChars:
		return invalid("these notes are too long; split them into a few decks")
	case utf8.RuneCountInString(strings.TrimSpace(p.Subject)) > maxSubject:
		return invalid("the subject can be at most 40 characters")
	}
	return nil
}

// ReviewParams is the learner's grade for a card.
type ReviewParams struct {
	// Grade is again, hard, good or easy.
	Grade string `json:"grade"`
}

// ExplainParams asks for a card to be explained.
type ExplainParams struct {
	// Confusion is optional: what the learner did not get.
	Confusion string `json:"confusion"`
}

// Validate runs before Explain.
func (p *ExplainParams) Validate() error {
	if utf8.RuneCountInString(p.Confusion) > maxConfusion {
		return invalid("keep the question under 300 characters")
	}
	return nil
}

// Deck is a deck as the app sees it.
type Deck struct {
	ID            string    `json:"id"`
	Title         string    `json:"title"`
	Subject       string    `json:"subject"`
	Summary       string    `json:"summary"`
	SourceKind    string    `json:"source_kind"`
	CardCount     int       `json:"card_count"`
	QuestionCount int       `json:"question_count"`
	Generator     string    `json:"generator"`
	CreatedAt     time.Time `json:"created_at"`
}

// Card is a card's review state after a review.
type Card struct {
	ID           string    `json:"id"`
	DueAt        time.Time `json:"due_at"`
	IntervalDays int       `json:"interval_days"`
	Reps         int       `json:"reps"`
	Lapses       int       `json:"lapses"`
}

// ExplainResponse is a fresh explanation of a card.
type ExplainResponse struct {
	Explanation string `json:"explanation"`
}

// Allowance is what the learner can do today.
type Allowance struct {
	DecksToday int `json:"decks_today"`
	// DailyLimit is 0 when there is no limit: on the learner's own key, or
	// offline.
	DailyLimit int `json:"daily_limit"`
	// OwnKey is whether the learner's own key writes text.
	OwnKey bool `json:"own_key"`
	// Model names the AI model, or "offline".
	Model string `json:"model"`
	// Vision is whether photos and handwriting can be read.
	Vision bool `json:"vision"`
	// Transcription is whether lectures can be transcribed.
	Transcription bool `json:"transcription"`
	// AI is false when the server runs without an AI key: decks come from
	// the offline generator, and photos and explanations are unavailable.
	AI bool `json:"ai"`
}

func deckOut(d *store.Deck) *Deck {
	return &Deck{
		ID: d.ID, Title: d.Title, Subject: d.Subject, Summary: d.Summary,
		SourceKind: d.SourceKind, CardCount: d.CardCount, QuestionCount: d.QuestionCount,
		Generator: d.Generator, CreatedAt: d.CreatedAt,
	}
}

func cardOut(c *store.Card) *Card {
	return &Card{ID: c.ID, DueAt: c.State.DueAt, IntervalDays: c.State.IntervalDays, Reps: c.State.Reps, Lapses: c.State.Lapses}
}

func invalid(msg string) error {
	return &errs.Error{Code: errs.InvalidArgument, Message: msg}
}

// ReadHandwritingParams carries a handwritten note's pages as images, drawn
// by the app from the note's ink.
type ReadHandwritingParams struct {
	Pages []PageImage `json:"pages"`
}

// PageImage is one page, as a base64 PNG or JPEG.
type PageImage struct {
	Data      string `json:"data"`
	MediaType string `json:"media_type"`
}

// Validate runs before ReadHandwriting.
func (p *ReadHandwritingParams) Validate() error {
	if len(p.Pages) == 0 || len(p.Pages) > maxInkPages {
		return invalid("send between 1 and 12 pages")
	}
	for _, pg := range p.Pages {
		if pg.MediaType != "image/png" && pg.MediaType != "image/jpeg" {
			return invalid("pages must be PNG or JPEG")
		}
		if len(pg.Data) > maxPageBytes*4/3+4 {
			return invalid("a page image is too large")
		}
	}
	return nil
}

// NoteText is a note's words after transcription.
type NoteText struct {
	Text string `json:"text"`
	// By names what transcribed it.
	By string `json:"by"`
}

// StudyGuide is a note's study guide, in Markdown.
// QuizParams asks for a quiz on a subject.
type QuizParams struct {
	// Questions is how many: 5, 10 or 20.
	Questions int `json:"questions"`
}

// Validate runs before MakeQuiz.
func (p *QuizParams) Validate() error {
	switch p.Questions {
	case 5, 10, 20:
		return nil
	}
	return invalid("a quiz has 5, 10 or 20 questions")
}

// MadeQuiz is a new quiz, stored and ready to take.
type MadeQuiz struct {
	ID string `json:"id"`
	// Questions is how many it has: fewer than asked when the material
	// holds less.
	Questions int    `json:"questions"`
	By        string `json:"by"`
}

type StudyGuide struct {
	Guide string `json:"guide"`
	By    string `json:"by"`
}

// AskParams is a question about the learner's notes.
type AskParams struct {
	Question string `json:"question"`
	// NoteID limits the question to one note. Empty asks all of them.
	NoteID string `json:"note_id"`
	// SourceID limits the question to one resource the learner is reading.
	// At most one of NoteID and SourceID is set.
	SourceID string `json:"source_id,omitempty"`
	// SourceIDs limits a question to a selected set of resources.
	SourceIDs []string `json:"source_ids,omitempty"`
	// Context is an already generated summary that a follow-up question refers to.
	Context string `json:"context,omitempty"`
}

// SummarizeParams selects the resources for an exam review.
type SummarizeParams struct {
	SourceIDs []string `json:"source_ids"`
}

// Validate runs before Ask.
func (p *AskParams) Validate() error {
	q := strings.TrimSpace(p.Question)
	if q == "" {
		return invalid("ask a question")
	}
	if utf8.RuneCountInString(q) > maxQuestion {
		return invalid("keep the question under 1000 characters")
	}
	if strings.TrimSpace(p.NoteID) != "" && (strings.TrimSpace(p.SourceID) != "" || len(p.SourceIDs) > 0) {
		return invalid("ask about a note or a resource, not both")
	}
	if strings.TrimSpace(p.SourceID) != "" && len(p.SourceIDs) > 0 {
		return invalid("choose one resource or a set of resources")
	}
	return nil
}

// AskResponse is an answer and the notes it drew on.
type AskResponse struct {
	Answer  string         `json:"answer"`
	Sources []AnswerSource `json:"sources"`
	By      string         `json:"by"`
}

// AnswerSource is a note, or a document in a subject's knowledge base, that
// an answer drew on.
type AnswerSource struct {
	ID    string `json:"id"`
	Title string `json:"title"`
	// Kind is note or source.
	Kind string `json:"kind"`
	// SubjectID is the note's or document's subject, if any.
	SubjectID string `json:"subject_id"`
}

// CheckKeyParams is a key a learner wants to use.
type CheckKeyParams struct {
	Provider string `json:"provider"`
	Key      string `json:"key" encore:"sensitive"`
}

// Validate runs before CheckKey.
func (p *CheckKeyParams) Validate() error {
	if strings.TrimSpace(p.Key) == "" || len(p.Key) > 500 {
		return invalid("paste your API key")
	}
	return nil
}

// KeyModels is what a key can do: the models for writing text and for
// transcribing recordings, suggested one first.
type KeyModels struct {
	Text   []string `json:"text"`
	Speech []string `json:"speech"`
}

// ImportDocumentParams names a PDF or PowerPoint deck the learner uploaded
// with the Interlude SDK.
type ImportDocumentParams struct {
	// FileID is the upload's storage ID.
	FileID string `json:"file_id"`
	// SubjectID is the subject the textbook joins.
	SubjectID string `json:"subject_id"`
}

// Validate runs before ImportDocument.
func (p *ImportDocumentParams) Validate() error {
	if strings.TrimSpace(p.FileID) == "" {
		return invalid("choose a file to import")
	}
	if strings.TrimSpace(p.SubjectID) == "" {
		return invalid("choose a subject for the document")
	}
	return nil
}

// ImportedSource is the textbook a document became.
type ImportedSource struct {
	ID    string `json:"id"`
	Title string `json:"title"`
	// Sections is how many pages or slides had words in them.
	Sections int `json:"sections"`
}

// CoverLink is a short-lived link to a textbook's cover.
type CoverLink struct {
	URL string `json:"url"`
}
