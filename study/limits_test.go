package study

import (
	"context"
	"errors"
	"strconv"
	"sync"
	"testing"
	"time"

	"encore.dev/beta/errs"

	"encore.app/study/store"
)

// fakeGenerations stands in for the generations table: counting is a plain
// read, as on Interlude, and slots are unique, as the slot column is.
type fakeGenerations struct {
	mu    sync.Mutex
	slots map[string]bool
	// counted is closed once every request has counted, so all of them
	// count before any claims: the race spend has to survive.
	counted *sync.WaitGroup
}

func (f *fakeGenerations) GenerationsSince(context.Context, string, time.Time) (int, error) {
	f.mu.Lock()
	n := len(f.slots)
	f.mu.Unlock()
	if f.counted != nil {
		f.counted.Done()
		f.counted.Wait()
	}
	return n, nil
}

func (f *fakeGenerations) ClaimGeneration(_ context.Context, kind, day string, n int) (bool, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	key := kind + "/" + day + "/" + strconv.Itoa(n)
	if f.slots[key] {
		return false, nil
	}
	f.slots[key] = true
	return true, nil
}

func TestSpendHoldsTheLimitWhenRequestsArriveTogether(t *testing.T) {
	const kind = store.GenerateTranscribe
	limit := dailyLimits[kind]
	requests := limit * 3

	var counted sync.WaitGroup
	counted.Add(requests)
	f := &fakeGenerations{slots: map[string]bool{}, counted: &counted}

	var wg sync.WaitGroup
	var mu sync.Mutex
	allowed, refused := 0, 0
	for range requests {
		wg.Add(1)
		go func() {
			defer wg.Done()
			err := (&Service{}).spend(context.Background(), f, brain{}, kind)
			mu.Lock()
			defer mu.Unlock()
			var e *errs.Error
			switch {
			case err == nil:
				allowed++
			case errors.As(err, &e) && e.Code == errs.ResourceExhausted:
				refused++
			default:
				t.Errorf("spend: %v", err)
			}
		}()
	}
	wg.Wait()

	if allowed != limit || refused != requests-limit {
		t.Errorf("allowed %d and refused %d of %d requests, want %d allowed", allowed, refused, requests, limit)
	}
}

func TestSpendRefusesOnceTheDayIsUsed(t *testing.T) {
	const kind = store.GenerateTranscribe
	f := &fakeGenerations{slots: map[string]bool{}}
	for i := range dailyLimits[kind] {
		if err := (&Service{}).spend(context.Background(), f, brain{}, kind); err != nil {
			t.Fatalf("request %d: %v", i+1, err)
		}
	}
	var e *errs.Error
	if err := (&Service{}).spend(context.Background(), f, brain{}, kind); !errors.As(err, &e) || e.Code != errs.ResourceExhausted {
		t.Errorf("request past the limit: got %v, want ResourceExhausted", err)
	}
}
