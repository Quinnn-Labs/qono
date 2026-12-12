package study

import (
	"context"
	"errors"
	"time"

	"encore.dev/beta/errs"

	"encore.app/study/generate"
	"encore.app/study/srs"
	"encore.app/study/store"
)

// ReviewCard records how well the learner recalled a card and schedules its
// next review.
//
//encore:api auth method=POST path=/cards/:id/review
func (s *Service) ReviewCard(ctx context.Context, id string, p *ReviewParams) (*Card, error) {
	grade, err := srs.ParseGrade(p.Grade)
	if err != nil {
		return nil, invalid(err.Error())
	}
	l := s.learner()
	card, err := l.Card(ctx, id)
	if errors.Is(err, store.ErrNotFound) {
		return nil, &errs.Error{Code: errs.NotFound, Message: "no such card"}
	}
	if err != nil {
		return nil, internal("reading the card", err)
	}
	now := time.Now()
	next := srs.Schedule(card.State, grade, now)
	updated, err := l.Reschedule(ctx, card, grade, next, now)
	if err != nil {
		return nil, internal("saving the review", err)
	}
	return cardOut(updated), nil
}

// ExplainCard explains a card in other words, with an example.
//
//encore:api auth method=POST path=/cards/:id/explain
func (s *Service) ExplainCard(ctx context.Context, id string, p *ExplainParams) (*ExplainResponse, error) {
	l := s.learner()
	card, err := l.Card(ctx, id)
	if errors.Is(err, store.ErrNotFound) {
		return nil, &errs.Error{Code: errs.NotFound, Message: "no such card"}
	}
	if err != nil {
		return nil, internal("reading the card", err)
	}
	deck, err := l.Deck(ctx, card.DeckID)
	if err != nil {
		return nil, internal("reading the deck", err)
	}
	if s.aiEnabled() {
		used, err := l.GenerationsSince(ctx, store.GenerateExplain, startOfDay(time.Now()))
		if err != nil {
			return nil, internal("counting today's explanations", err)
		}
		if used >= DailyExplainLimit {
			return nil, &errs.Error{Code: errs.ResourceExhausted, Message: "that's today's explanations done. Come back tomorrow"}
		}
		if err := l.LogGeneration(ctx, store.GenerateExplain); err != nil {
			return nil, internal("counting the explanation", err)
		}
	}
	text, err := s.gen.Explain(ctx, generate.Explanation{
		Front: card.Front, Back: card.Back,
		DeckTitle: deck.Title, DeckSummary: deck.Summary,
		LearnerAsked: p.Confusion,
	})
	if errors.Is(err, generate.ErrUnavailable) {
		return nil, &errs.Error{Code: errs.FailedPrecondition, Message: "explanations need AI, which this server has turned off"}
	}
	if err != nil {
		return nil, internal("explaining the card", err)
	}
	return &ExplainResponse{Explanation: text}, nil
}
