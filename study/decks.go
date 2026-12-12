package study

import (
	"context"
	"errors"
	"strings"
	"time"

	"encore.dev/beta/errs"
	"encore.dev/rlog"

	"encore.app/study/generate"
	"encore.app/study/store"
)

// CreateDeck makes a deck from the learner's notes or a photo of a page.
//
// The deck row is written first, marked building, then its cards and
// questions, then it is marked ready. The app lists only ready decks, so if
// anything fails partway the learner sees an error, not half a deck, and the
// leftovers are cleaned up.
//
//encore:api auth method=POST path=/decks
func (s *Service) CreateDeck(ctx context.Context, p *CreateDeckParams) (*Deck, error) {
	if p.PhotoID != "" && !s.aiEnabled() {
		return nil, generationError(generate.ErrUnavailable)
	}
	l := s.learner()
	now := time.Now()

	used, err := l.GenerationsSince(ctx, store.GenerateDeck, startOfDay(now))
	if err != nil {
		return nil, internal("counting today's decks", err)
	}
	if used >= DailyDeckLimit {
		return nil, &errs.Error{Code: errs.ResourceExhausted, Message: "that's today's decks done. Come back tomorrow for more"}
	}

	notes := generate.Notes{Text: strings.TrimSpace(p.Notes), Subject: strings.TrimSpace(p.Subject)}
	kind := "text"
	if p.PhotoID != "" {
		kind = "photo"
		photo, err := l.Photo(ctx, strings.TrimSpace(p.PhotoID))
		switch {
		case errors.Is(err, store.ErrNotFound):
			return nil, &errs.Error{Code: errs.NotFound, Message: "that photo is gone; take it again"}
		case errors.Is(err, store.ErrNotAPhoto):
			return nil, invalid("use a JPEG, PNG, WebP or GIF photo under 5 MB")
		case err != nil:
			return nil, internal("fetching the photo", err)
		}
		notes.Image, notes.ImageMediaType = photo.Bytes, photo.ContentType
	}

	if err := l.LogGeneration(ctx, store.GenerateDeck); err != nil {
		return nil, internal("counting the deck", err)
	}
	made, err := s.gen.Deck(ctx, notes)
	if err != nil {
		return nil, generationError(err)
	}

	deck, err := l.CreateDeck(ctx, store.NewDeck{
		Title: made.Title, Subject: made.Subject, Summary: made.Summary,
		SourceKind: kind, SourceText: notes.Text, SourceFileID: strings.TrimSpace(p.PhotoID),
		Generator: s.gen.Name(),
	})
	if err != nil {
		return nil, internal("saving the deck", err)
	}

	cards := make([]store.NewCard, len(made.Cards))
	for i, c := range made.Cards {
		cards[i] = store.NewCard{Front: c.Front, Back: c.Back}
	}
	questions := make([]store.NewQuestion, len(made.Questions))
	for i, q := range made.Questions {
		questions[i] = store.NewQuestion{Prompt: q.Prompt, Choices: q.Choices, AnswerIndex: q.AnswerIndex, Explanation: q.Explanation}
	}
	if err := l.AddContent(ctx, deck.ID, cards, questions, now); err != nil {
		s.discard(l, deck.ID)
		return nil, internal("saving the cards", err)
	}
	ready, err := l.MarkReady(ctx, deck.ID, len(cards), len(questions))
	if err != nil {
		s.discard(l, deck.ID)
		return nil, internal("finishing the deck", err)
	}
	return deckOut(ready), nil
}

// DeleteDeck deletes a deck with its cards, questions and review history.
//
//encore:api auth method=DELETE path=/decks/:id
func (s *Service) DeleteDeck(ctx context.Context, id string) error {
	err := s.learner().DeleteDeck(ctx, id)
	if errors.Is(err, store.ErrNotFound) {
		return &errs.Error{Code: errs.NotFound, Message: "no such deck"}
	}
	if err != nil {
		return internal("deleting the deck", err)
	}
	return nil
}

// GetAllowance says how many decks the learner has made today, and whether
// AI features are on.
//
//encore:api auth method=GET path=/allowance
func (s *Service) GetAllowance(ctx context.Context) (*Allowance, error) {
	used, err := s.learner().GenerationsSince(ctx, store.GenerateDeck, startOfDay(time.Now()))
	if err != nil {
		return nil, internal("counting today's decks", err)
	}
	return &Allowance{DecksToday: used, DailyLimit: DailyDeckLimit, AI: s.aiEnabled()}, nil
}

// aiEnabled reports whether decks come from Claude rather than the offline
// generator.
func (s *Service) aiEnabled() bool {
	_, offline := s.gen.(generate.Offline)
	return !offline
}

// discard removes a deck whose generation failed. It runs on its own
// context: the request's may be what was cancelled.
func (s *Service) discard(l *store.Learner, deckID string) {
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	if err := l.DeleteDeck(ctx, deckID); err != nil {
		rlog.Error("cleaning up a failed deck", "deck", deckID, "err", err)
	}
}

func generationError(err error) error {
	switch {
	case errors.Is(err, generate.ErrUnavailable):
		return &errs.Error{Code: errs.FailedPrecondition, Message: "reading photos needs AI, which this server has turned off. Type your notes instead"}
	case errors.Is(err, generate.ErrNothingToStudy):
		return invalid("couldn't find anything to study there. Try clearer notes or a sharper photo")
	case errors.Is(err, generate.ErrDeclined):
		return invalid("the AI couldn't work with these notes. Try different ones")
	}
	return internal("generating the deck", err)
}

func internal(what string, err error) error {
	rlog.Error(what, "err", err)
	return &errs.Error{Code: errs.Unavailable, Message: "something went wrong " + what + "; try again"}
}

func startOfDay(t time.Time) time.Time {
	y, m, d := t.UTC().Date()
	return time.Date(y, m, d, 0, 0, 0, 0, time.UTC)
}
