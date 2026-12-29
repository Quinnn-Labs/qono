package study

import (
	"context"
	"time"
)

// DeleteAccount erases everything Qono keeps for the learner: notes, decks,
// quizzes, chats, resources, recordings and settings. It cannot be undone.
// The app then deletes the login itself with the Interlude SDK. If either
// step fails, the learner can start again.
//
//encore:api auth method=DELETE path=/account
func (s *Service) DeleteAccount(ctx context.Context) error {
	if err := s.learner().Erase(ctx, startOfDay(time.Now())); err != nil {
		return internal("deleting the account", err)
	}
	return nil
}
