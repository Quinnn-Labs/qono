package generate

import (
	"context"
	"errors"
	"testing"
)

func TestNormalizeQuizKeepsGoodQuestionsUpToN(t *testing.T) {
	qs := []Question{
		{Prompt: "A?", Choices: []string{"x", "y", "z", "w"}, AnswerIndex: 1, Explanation: "because"},
		{Prompt: "", Choices: []string{"x", "y"}, AnswerIndex: 0},  // no prompt
		{Prompt: "B?", Choices: []string{"x", "y"}, AnswerIndex: 5}, // answer out of range
		{Prompt: "C?", Choices: []string{"p", "q", "r"}, AnswerIndex: 2},
		{Prompt: "D?", Choices: []string{"p", "q"}, AnswerIndex: 0},
	}
	got, err := NormalizeQuiz(qs, 2)
	if err != nil {
		t.Fatal(err)
	}
	if len(got) != 2 || got[0].Prompt != "A?" || got[1].Prompt != "C?" {
		t.Fatalf("got %+v", got)
	}
	if _, err := NormalizeQuiz(qs[1:3], 5); !errors.Is(err, ErrNothingToStudy) {
		t.Fatalf("want ErrNothingToStudy, got %v", err)
	}
}

func TestOfflineQuizFromDefinitions(t *testing.T) {
	notes := "Mitosis: cell division making two identical cells\nMeiosis: cell division making four sex cells\nOsmosis: water moving across a membrane\nDiffusion: particles spreading from high to low concentration\nEnzyme: a protein that speeds up reactions"
	qs, err := Offline{}.Quiz(context.Background(), "Biology", notes, nil, 3)
	if err != nil {
		t.Fatal(err)
	}
	if len(qs) != 3 {
		t.Fatalf("want 3 questions, got %d", len(qs))
	}
	for _, q := range qs {
		if q.AnswerIndex < 0 || q.AnswerIndex >= len(q.Choices) {
			t.Fatalf("bad answer index in %+v", q)
		}
	}
	if _, err := (Offline{}).Quiz(context.Background(), "Biology", "Too little.", nil, 5); !errors.Is(err, ErrNothingToStudy) {
		t.Fatalf("want ErrNothingToStudy, got %v", err)
	}
}
