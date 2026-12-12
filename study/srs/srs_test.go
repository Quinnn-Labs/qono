package srs

import (
	"testing"
	"time"
)

var now = time.Date(2026, 12, 10, 9, 0, 0, 0, time.UTC)

func days(n int) time.Time { return now.Add(time.Duration(n) * 24 * time.Hour) }

func TestNewCardIsDueNow(t *testing.T) {
	s := New(now)
	if !s.DueAt.Equal(now) || s.Ease != InitialEase || s.Reps != 0 {
		t.Fatalf("New = %+v", s)
	}
}

func TestGoodClimbsThroughFixedStepsThenMultiplies(t *testing.T) {
	s := New(now)
	want := []int{1, 3, 8, 20, 50}
	for i, w := range want {
		s = Schedule(s, Good, now)
		if s.IntervalDays != w {
			t.Fatalf("review %d: interval = %d, want %d", i+1, s.IntervalDays, w)
		}
	}
	if s.Reps != len(want) || s.Ease != InitialEase {
		t.Errorf("after %d goods: %+v", len(want), s)
	}
}

func TestAgainResetsAndCountsALapseOnlyForLearnedCards(t *testing.T) {
	fresh := Schedule(New(now), Again, now)
	if fresh.Lapses != 0 || fresh.IntervalDays != 1 || !fresh.DueAt.Equal(days(1)) {
		t.Errorf("again on a new card = %+v", fresh)
	}

	learned := State{IntervalDays: 20, Ease: 2.5, Reps: 4, DueAt: now}
	got := Schedule(learned, Again, now)
	if got.Lapses != 1 || got.Reps != 0 || got.IntervalDays != 1 {
		t.Errorf("again on a learned card = %+v", got)
	}
	if got.Ease != 2.3 {
		t.Errorf("ease = %v, want 2.3", got.Ease)
	}
}

func TestEaseStaysWithinBounds(t *testing.T) {
	s := New(now)
	for range 20 {
		s = Schedule(s, Again, now)
	}
	if s.Ease != minEase {
		t.Errorf("ease after many agains = %v, want %v", s.Ease, minEase)
	}
	for range 20 {
		s = Schedule(s, Easy, now)
	}
	if s.Ease != maxEase {
		t.Errorf("ease after many easies = %v, want %v", s.Ease, maxEase)
	}
	if s.IntervalDays != maxIntervalDays {
		t.Errorf("interval = %d, want the cap %d", s.IntervalDays, maxIntervalDays)
	}
}

func TestHardAlwaysMovesForward(t *testing.T) {
	s := State{IntervalDays: 1, Ease: minEase, Reps: 3}
	got := Schedule(s, Hard, now)
	if got.IntervalDays <= s.IntervalDays {
		t.Errorf("hard interval = %d, want more than %d", got.IntervalDays, s.IntervalDays)
	}
}

func TestEasyBeatsGoodBeatsHard(t *testing.T) {
	s := State{IntervalDays: 10, Ease: 2.5, Reps: 3}
	h, g, e := Schedule(s, Hard, now), Schedule(s, Good, now), Schedule(s, Easy, now)
	if !(h.IntervalDays < g.IntervalDays && g.IntervalDays < e.IntervalDays) {
		t.Errorf("intervals hard/good/easy = %d/%d/%d", h.IntervalDays, g.IntervalDays, e.IntervalDays)
	}
}

func TestParseGrade(t *testing.T) {
	for _, ok := range []string{"again", "hard", "good", "easy"} {
		if _, err := ParseGrade(ok); err != nil {
			t.Errorf("ParseGrade(%q): %v", ok, err)
		}
	}
	for _, bad := range []string{"", "GOOD", "perfect"} {
		if _, err := ParseGrade(bad); err == nil {
			t.Errorf("ParseGrade(%q) accepted", bad)
		}
	}
}
