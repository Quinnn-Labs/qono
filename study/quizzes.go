package study

import (
	"context"
	"errors"
	"strings"
	"unicode/utf8"

	"encore.dev/beta/errs"

	"encore.app/study/store"
)

// quizRefs is how many resource passages a quiz reads, spread evenly through
// them so the questions cover the whole of a book, not its first chapter.
const quizRefs = 14

// MakeQuiz writes a multiple-choice quiz on a subject, from its notes and
// resources, and stores it for the learner to take.
//
//encore:api auth method=POST path=/subjects/:id/quiz
func (s *Service) MakeQuiz(ctx context.Context, id string, p *QuizParams) (*MadeQuiz, error) {
	b, err := s.ai()
	if err != nil {
		return nil, err
	}
	if b.offline() {
		return nil, unavailable("quizzes need AI: add your own AI key in Settings")
	}
	l := s.learner()
	name, err := l.SubjectName(ctx, id)
	if errors.Is(err, store.ErrNotFound) {
		return nil, &errs.Error{Code: errs.NotFound, Message: "that subject is gone"}
	}
	if err != nil {
		return nil, internal("reading the subject", err)
	}

	// The subject's notes, newest first, up to what a request can hold.
	all, err := l.Notes(ctx)
	if err != nil {
		return nil, internal("reading your notes", err)
	}
	var notes strings.Builder
	for _, n := range all {
		if n.SubjectID != id || strings.TrimSpace(n.Text) == "" {
			continue
		}
		piece := "## " + titleOr(n.Title) + "\n" + strings.TrimSpace(n.Text) + "\n\n"
		left := maxNotesChars - utf8.RuneCountInString(notes.String())
		if left <= 0 {
			break
		}
		notes.WriteString(clipRunes(piece, left))
	}
	refs := spread(passageSources(s.passages(ctx, l, id)), quizRefs)
	if utf8.RuneCountInString(strings.TrimSpace(notes.String())) < minNotesChars && len(refs) == 0 {
		return nil, invalid("add a few notes or a resource to " + name + " first, so there's something to quiz you on")
	}

	if err := s.spend(ctx, l, b, store.GenerateQuiz); err != nil {
		return nil, err
	}
	qs, err := b.gen.Quiz(ctx, name, notes.String(), refs, p.Questions)
	if err != nil {
		return nil, generationError(err)
	}
	quizID, err := l.AddQuiz(ctx, id, qs, b.gen.Name())
	if err != nil {
		return nil, internal("saving the quiz", err)
	}
	return &MadeQuiz{ID: quizID, Questions: len(qs), By: b.gen.Name()}, nil
}

// spread picks up to n items evenly from the whole of xs, in order.
func spread[T any](xs []T, n int) []T {
	if len(xs) <= n {
		return xs
	}
	out := make([]T, 0, n)
	for i := range n {
		out = append(out, xs[i*len(xs)/n])
	}
	return out
}
