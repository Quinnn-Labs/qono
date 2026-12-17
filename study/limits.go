package study

import (
	"context"
	"time"

	"encore.dev/beta/errs"

	"encore.app/study/store"
)

// dailyLimits is how many of each AI request a learner may make per UTC
// day on the server's key. Every one costs whoever runs the server. Nothing
// is counted on a learner's own key, or offline.
var dailyLimits = map[string]int{
	store.GenerateDeck:        20,
	store.GenerateExplain:     100,
	store.GenerateGuide:       30,
	store.GenerateAsk:         200,
	store.GenerateHandwriting: 60,
	store.GenerateTranscribe:  10,
}

var limitMessages = map[string]string{
	store.GenerateDeck:        "that's today's decks done. Come back tomorrow for more",
	store.GenerateExplain:     "that's today's explanations done. Come back tomorrow",
	store.GenerateGuide:       "that's today's study guides done. Come back tomorrow",
	store.GenerateAsk:         "that's today's questions done. Come back tomorrow",
	store.GenerateHandwriting: "that's today's handwriting reads done. Come back tomorrow",
	store.GenerateTranscribe:  "that's today's lecture transcriptions done. Come back tomorrow",
}

// spend checks the learner has an AI request of this kind left today, and
// counts it. It counts before the request runs, so a failed request still
// counts: retrying cannot be used to get around the limit. Requests on the
// learner's own key, or offline, are not limited.
func (s *Service) spend(ctx context.Context, l generations, b brain, kind string) error {
	if b.own || b.offline() {
		return nil
	}
	used, err := l.GenerationsSince(ctx, kind, startOfDay(time.Now()))
	if err != nil {
		return internal("counting today's requests", err)
	}
	if used >= dailyLimits[kind] {
		return &errs.Error{Code: errs.ResourceExhausted, Message: limitMessages[kind]}
	}
	if err := l.LogGeneration(ctx, kind); err != nil {
		return internal("counting the request", err)
	}
	return nil
}

// generations counts and logs a learner's AI requests: a store.Learner when
// they are signed in, a store.Owner when the server works for them unasked.
type generations interface {
	GenerationsSince(ctx context.Context, kind string, t time.Time) (int, error)
	LogGeneration(ctx context.Context, kind string) error
}

func startOfDay(t time.Time) time.Time {
	y, m, d := t.UTC().Date()
	return time.Date(y, m, d, 0, 0, 0, 0, time.UTC)
}
