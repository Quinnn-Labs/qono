package study

import (
	"context"
	"time"

	"encore.dev/cron"
	"encore.dev/rlog"
)

// Notes in the bin are deleted for good after store.BinRetention (30 days),
// as the app tells learners.
var _ = cron.NewJob("empty-bins", cron.JobConfig{
	Title:    "Delete notes that have been in the bin for 30 days",
	Every:    6 * cron.Hour,
	Endpoint: EmptyBins,
})

// EmptyBins deletes old notes from every learner's bin, a batch at a time.
// It is idempotent: a run that stops partway is finished by the next.
//
//encore:api private
func (s *Service) EmptyBins(ctx context.Context) error {
	n, err := s.store.EmptyBins(ctx, time.Now(), 200)
	if n > 0 {
		rlog.Info("emptied old notes from bins", "notes", n)
	}
	return err
}
