// Package srs schedules flashcard reviews with spaced repetition.
//
// It is a small variant of SM-2, the algorithm behind most flashcard apps: a
// card the learner remembers comes back after a growing interval, and one
// they forget comes back the next day and starts climbing again. Each card
// carries an ease factor that drifts with how hard the learner finds it.
//
// The package is pure: Schedule takes the card's state, a grade and the time,
// and returns the new state. It does no I/O, so the study service decides
// when to call it and where to store the result.
package srs

import (
	"fmt"
	"math"
	"time"
)

// Grade is how well the learner recalled a card.
type Grade string

// The four grades the app offers.
const (
	Again Grade = "again" // forgot it
	Hard  Grade = "hard"  // recalled it, with effort
	Good  Grade = "good"  // recalled it
	Easy  Grade = "easy"  // recalled it instantly
)

// ParseGrade checks a grade sent by the app.
func ParseGrade(s string) (Grade, error) {
	switch g := Grade(s); g {
	case Again, Hard, Good, Easy:
		return g, nil
	}
	return "", fmt.Errorf("grade must be again, hard, good or easy, not %q", s)
}

// Ease bounds. SM-2's floor of 1.3 stops a hard card from collapsing to a
// one-day interval forever; the ceiling keeps easy cards from vanishing for
// years after a lucky streak.
const (
	InitialEase = 2.5
	minEase     = 1.3
	maxEase     = 3.0
	// maxIntervalDays caps how far ahead a card can go, so nothing learned
	// disappears for more than a year.
	maxIntervalDays = 365
)

// State is a card's review state.
type State struct {
	IntervalDays int
	Ease         float64
	Reps         int // successful reviews in a row
	Lapses       int // times forgotten after being learned
	DueAt        time.Time
}

// New is the state of a card never reviewed: due now.
func New(now time.Time) State {
	return State{Ease: InitialEase, DueAt: now}
}

// Schedule returns the state after the learner grades the card at now.
func Schedule(s State, g Grade, now time.Time) State {
	if s.Ease == 0 {
		s.Ease = InitialEase
	}
	next := s
	switch g {
	case Again:
		if s.Reps > 0 {
			next.Lapses++
		}
		next.Reps = 0
		next.IntervalDays = 1
		next.Ease = s.Ease - 0.2
	case Hard:
		next.Reps++
		next.IntervalDays = grow(s, 1.2)
		next.Ease = s.Ease - 0.15
	case Good:
		next.Reps++
		next.IntervalDays = firstSteps(s.Reps, 1, 3, s, s.Ease)
	case Easy:
		next.Reps++
		next.IntervalDays = firstSteps(s.Reps, 3, 6, s, s.Ease*1.3)
		next.Ease = s.Ease + 0.15
	}
	next.Ease = clamp(next.Ease, minEase, maxEase)
	next.IntervalDays = min(max(next.IntervalDays, 1), maxIntervalDays)
	next.DueAt = now.Add(time.Duration(next.IntervalDays) * 24 * time.Hour)
	return next
}

// firstSteps gives the first two intervals as fixed steps, then multiplies.
func firstSteps(reps, first, second int, s State, factor float64) int {
	switch reps {
	case 0:
		return first
	case 1:
		return second
	}
	return grow(s, factor)
}

// grow multiplies the interval, always moving it forward by at least a day.
func grow(s State, factor float64) int {
	n := int(math.Round(float64(s.IntervalDays) * factor))
	return max(n, s.IntervalDays+1)
}

func clamp(v, lo, hi float64) float64 {
	return math.Min(math.Max(v, lo), hi)
}
