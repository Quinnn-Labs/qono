package store

import (
	"context"

	interlude "github.com/quinnn-labs/interlude-go"

	"encore.app/study/generate"
)

// SubjectName reads one of the learner's subjects' names; ErrNotFound if it
// is not theirs or is gone.
func (l *Learner) SubjectName(ctx context.Context, id string) (string, error) {
	row, err := l.as.Table(SubjectsTable).Get(ctx, id)
	if err != nil {
		return "", notFound(err)
	}
	return str(row["name"]), nil
}

// AddQuiz stores a new quiz on a subject and returns its ID. The learner
// takes it in the app, which records their answers and score.
func (l *Learner) AddQuiz(ctx context.Context, subjectID string, questions []generate.Question, by string) (string, error) {
	row, err := l.as.Table(QuizzesTable).Insert(ctx, interlude.Row{
		"owner_id":   l.ID,
		"subject_id": subjectID,
		"questions":  questions,
		"total":      len(questions),
		"made_by":    by,
	})
	if err != nil {
		return "", err
	}
	return str(row["id"]), nil
}
