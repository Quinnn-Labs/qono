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
	// DailyDeckLimit is how many decks a learner may make per UTC day. Every
	// deck costs an AI call, and Qono is free.
	DailyDeckLimit = 20
	// DailyExplainLimit is how many cards a learner may have explained per
	// UTC day.
	DailyExplainLimit = 100
)

// CreateDeckParams is either typed notes or a page photo.
type CreateDeckParams struct {
	// Notes is typed or pasted notes.
	Notes string `json:"notes"`
	// PhotoID is the storage ID of a page photo the learner uploaded with
	// the Interlude SDK.
	PhotoID string `json:"photo_id"`
	// Subject is an optional hint, such as "Biology".
	Subject string `json:"subject"`
}

// Validate runs before CreateDeck.
func (p *CreateDeckParams) Validate() error {
	notes, photo := strings.TrimSpace(p.Notes), strings.TrimSpace(p.PhotoID)
	switch {
	case notes == "" && photo == "":
		return invalid("add some notes or a photo of a page")
	case notes != "" && photo != "":
		return invalid("send notes or a photo, not both")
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
	DailyLimit int `json:"daily_limit"`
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
