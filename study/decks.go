package study

import (
	"context"
	"errors"
	"strings"
	"time"
	"unicode/utf8"

	"encore.dev/beta/errs"
	"encore.dev/rlog"

	"encore.app/study/generate"
	"encore.app/study/store"
)

// CreateDeck makes a deck from typed notes, a photo of a page, or one of the
// learner's notes.
//
// The deck row is written first, marked building, then its cards and
// questions, then it is marked ready. The app lists only ready decks, so if
// anything fails partway the learner sees an error, not half a deck, and the
// leftovers are cleaned up.
//
//encore:api auth method=POST path=/decks
func (s *Service) CreateDeck(ctx context.Context, p *CreateDeckParams) (*Deck, error) {
	b, err := s.ai()
	if err != nil {
		return nil, err
	}
	if p.PhotoID != "" && !b.gen.CanSee() {
		return nil, unavailable("reading photos needs an AI model that sees images, which this server doesn't have. Type your notes instead")
	}
	l := s.learner()
	now := time.Now()

	notes := generate.Notes{Text: strings.TrimSpace(p.Notes), Subject: strings.TrimSpace(p.Subject)}
	kind := "text"
	subjectID := strings.TrimSpace(p.SubjectID)
	noteID := strings.TrimSpace(p.NoteID)
	if noteID != "" {
		note, err := l.Note(ctx, noteID)
		if errors.Is(err, store.ErrNotFound) {
			return nil, &errs.Error{Code: errs.NotFound, Message: "no such note"}
		}
		if err != nil {
			return nil, internal("reading the note", err)
		}
		if utf8.RuneCountInString(strings.TrimSpace(note.Text)) < minNotesChars {
			return nil, invalid("this note needs more words before Qono can make cards from it")
		}
		notes.Text = clipRunes(note.Text, maxNotesChars)
		if notes.Subject == "" {
			notes.Subject = note.Title
		}
		if subjectID == "" {
			subjectID = note.SubjectID
		}
		kind = "note"
	}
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
		notes.Image = &generate.Image{Bytes: photo.Bytes, MediaType: photo.ContentType}
	}

	if err := s.spend(ctx, l, b, store.GenerateDeck); err != nil {
		return nil, err
	}
	made, err := b.gen.Deck(ctx, notes)
	if err != nil {
		return nil, generationError(err)
	}

	deck, err := l.CreateDeck(ctx, store.NewDeck{
		Title: made.Title, Subject: made.Subject, Summary: made.Summary,
		SourceKind: kind, SourceText: notes.Text, SourceFileID: strings.TrimSpace(p.PhotoID),
		Generator: b.gen.Name(), NoteID: noteID, SubjectID: subjectID,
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

// GetAllowance says which AI features the learner has, with their own keys
// or the server's, and how many decks they have made today on the server's
// key.
//
//encore:api auth method=GET path=/allowance
func (s *Service) GetAllowance(ctx context.Context) (*Allowance, error) {
	b, err := s.ai()
	if err != nil {
		return nil, err
	}
	used, limit := 0, dailyLimits[store.GenerateDeck]
	switch {
	case b.own || b.offline():
		limit = 0 // unlimited
	default:
		if used, err = s.learner().GenerationsSince(ctx, store.GenerateDeck, startOfDay(time.Now())); err != nil {
			return nil, internal("counting today's decks", err)
		}
	}
	return &Allowance{
		DecksToday:    used,
		DailyLimit:    limit,
		AI:            !b.offline(),
		OwnKey:        b.own,
		Model:         b.gen.Name(),
		Vision:        b.gen.CanSee(),
		Transcription: b.speech != nil,
	}, nil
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
		return unavailable("this needs AI, which this server has turned off")
	case errors.Is(err, generate.ErrNothingToStudy):
		return invalid("couldn't find anything to study there. Try clearer notes or a sharper photo")
	case errors.Is(err, generate.ErrDeclined):
		return invalid("the AI couldn't work with these notes. Try different ones")
	case errors.Is(err, generate.ErrBadKey):
		return &errs.Error{Code: errs.PermissionDenied, Message: "your AI provider refused the key. Check it in Settings"}
	case errors.Is(err, generate.ErrRateLimited):
		return &errs.Error{Code: errs.ResourceExhausted, Message: "your AI provider is turning requests away: too many at once, or the account is out of credit. Try again in a minute"}
	}
	return internal("talking to the AI", err)
}

func unavailable(msg string) error {
	return &errs.Error{Code: errs.FailedPrecondition, Message: msg}
}

func internal(what string, err error) error {
	rlog.Error(what, "err", err)
	return &errs.Error{Code: errs.Unavailable, Message: "something went wrong " + what + "; try again"}
}

// clipRunes cuts s to at most n characters.
func clipRunes(s string, n int) string {
	if utf8.RuneCountInString(s) <= n {
		return s
	}
	return string([]rune(s)[:n])
}
