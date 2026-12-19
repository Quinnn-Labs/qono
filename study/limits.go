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
	store.GenerateQuiz:        30,
	store.GenerateHandwriting: 60,
	store.GenerateTranscribe:  10,
}

var limitMessages = map[string]string{
	store.GenerateDeck:        "that's today's decks done. Come back tomorrow for more",
	store.GenerateExplain:     "that's today's explanations done. Come back tomorrow",
	store.GenerateGuide:       "that's today's study guides done. Come back tomorrow",
	store.GenerateAsk:         "that's today's questions done. Come back tomorrow",
	store.GenerateQuiz:        "that's today's quizzes done. Come back tomorrow",
	store.GenerateHandwriting: "that's today's handwriting reads done. Come back tomorrow",
	store.GenerateTranscribe:  "that's today's lecture transcriptions done. Come back tomorrow",
}

// spend checks the learner has an AI request of this kind left today, and
// counts it. It counts before the request runs, so a failed request still
// counts: retrying cannot be used to get around the limit. Requests on the
// learner's own key, or offline, are not limited.
//
// Each request claims one of the day's numbered slots, 1 to the limit, and
// the generations table lets each slot be taken once. Requests that arrive
// together and count the same number of rows each try the same slot first;
// one gets it and the others move on to the next. Once every slot is
// taken, the rest are refused, so the limit holds however many arrive at
// once.
func (s *Service) spend(ctx context.Context, l generations, b brain, kind string) error {
	if b.own || b.offline() {
		return nil
	}
	day := startOfDay(time.Now())
	used, err := l.GenerationsSince(ctx, kind, day)
	if err != nil {
		return internal("counting today's requests", err)
	}
	for n := used + 1; n <= dailyLimits[kind]; n++ {
		ok, err := l.ClaimGeneration(ctx, kind, day.Format(time.DateOnly), n)
		if err != nil {
			return internal("counting the request", err)
		}
		if ok {
			return nil
		}
	}
	return &errs.Error{Code: errs.ResourceExhausted, Message: limitMessages[kind]}
}

// generations counts and claims a learner's AI requests: a store.Learner
// when they are signed in, a store.Owner when the server works for them
// unasked.
type generations interface {
	GenerationsSince(ctx context.Context, kind string, t time.Time) (int, error)
	ClaimGeneration(ctx context.Context, kind, day string, n int) (bool, error)
}

func startOfDay(t time.Time) time.Time {
	y, m, d := t.UTC().Date()
	return time.Date(y, m, d, 0, 0, 0, 0, time.UTC)
}
