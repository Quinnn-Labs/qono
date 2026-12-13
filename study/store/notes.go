package store

import (
	"context"
	"fmt"
	"time"

	interlude "github.com/quinnn-labs/interlude-go"
)

// Note is a stored note, without its blocks or ink.
type Note struct {
	ID          string
	Title       string
	Kind        string
	Text        string
	TextBy      string
	AudioFileID string
	InBin       bool
}

func noteFrom(r interlude.Row) *Note {
	return &Note{
		ID:          str(r["id"]),
		Title:       str(r["title"]),
		Kind:        str(r["kind"]),
		Text:        str(r["text"]),
		TextBy:      str(r["text_by"]),
		AudioFileID: str(r["audio_file_id"]),
		InBin:       r["deleted_at"] != nil,
	}
}

// Note reads one of the learner's notes.
func (l *Learner) Note(ctx context.Context, id string) (*Note, error) {
	row, err := l.as.Table(NotesTable).Get(ctx, id)
	if err != nil {
		return nil, notFound(err)
	}
	return noteFrom(row), nil
}

// maxNotesRead is how many notes a question across all notes reads, newest
// first.
const maxNotesRead = 300

// Notes reads the learner's notes that are not in the bin and have text,
// newest first.
func (l *Learner) Notes(ctx context.Context) ([]*Note, error) {
	rows, err := l.as.Table(NotesTable).List(ctx, &interlude.ListOptions{
		Filters: []interlude.Filter{
			{Column: "deleted_at", Op: interlude.OpIs, Value: "null"},
			{Column: "text", Op: interlude.OpNeq, Value: ""},
		},
		OrderBy: "updated_at",
		Order:   "DESC",
		Limit:   maxNotesRead,
	})
	if err != nil {
		return nil, err
	}
	notes := make([]*Note, len(rows))
	for i, r := range rows {
		notes[i] = noteFrom(r)
	}
	return notes, nil
}

// SetText stores a note's transcribed words and what transcribed them.
func (l *Learner) SetText(ctx context.Context, id, text, by string) (*Note, error) {
	row, err := l.as.Table(NotesTable).Update(ctx, id, interlude.Row{"text": text, "text_by": by})
	if err != nil {
		return nil, notFound(err)
	}
	return noteFrom(row), nil
}

// SetGuide stores a note's study guide and what wrote it.
func (l *Learner) SetGuide(ctx context.Context, id, guide, by string) error {
	_, err := l.as.Table(NotesTable).Update(ctx, id, interlude.Row{"guide": guide, "guide_by": by})
	return notFound(err)
}

// MessageSource is a note an answer drew on.
type MessageSource struct {
	ID    string `json:"id"`
	Title string `json:"title"`
}

// AddExchange logs a question and its answer, about one note or (noteID
// empty) all of them.
func (l *Learner) AddExchange(ctx context.Context, noteID, question, answer string, sources []MessageSource, model string) error {
	t := l.as.Table(MessagesTable)
	if _, err := t.Insert(ctx, interlude.Row{
		"owner_id": l.ID, "note_id": nullIfEmpty(noteID), "role": "learner", "text": question,
	}); err != nil {
		return err
	}
	// The answer is written after the question, so created_at orders them.
	_, err := t.Insert(ctx, interlude.Row{
		"owner_id": l.ID, "note_id": nullIfEmpty(noteID), "role": "qono", "text": answer,
		"sources": sources, "model": model,
	})
	return err
}

// PurgeNote deletes a note for good: its pages, its chat, its recording and
// the note. Decks made from it are kept, as decks of their own.
func (l *Learner) PurgeNote(ctx context.Context, id string) error {
	note, err := l.Note(ctx, id)
	if err != nil {
		return err
	}
	for _, table := range []string{PagesTable, MessagesTable} {
		if err := l.deleteMine(ctx, table, "note_id", id); err != nil {
			return err
		}
	}
	if err := l.unlinkDecks(ctx, id); err != nil {
		return err
	}
	if note.AudioFileID != "" {
		if err := l.deleteFile(ctx, note.AudioFileID); err != nil {
			return fmt.Errorf("deleting the recording: %w", err)
		}
	}
	return notFound(l.as.Table(NotesTable).Delete(ctx, id))
}

// unlinkDecks clears note_id on the learner's decks made from a note.
func (l *Learner) unlinkDecks(ctx context.Context, noteID string) error {
	mine := []interlude.Filter{
		{Column: "note_id", Op: interlude.OpEq, Value: noteID},
		{Column: "owner_id", Op: interlude.OpEq, Value: l.ID},
	}
	t := l.s.server.Table(DecksTable)
	n, err := count(ctx, t, mine)
	if err != nil || n == 0 {
		return err
	}
	_, err = t.UpdateMatching(ctx, interlude.Row{"note_id": nil}, interlude.MatchingOptions{Filters: mine, Expected: n})
	return err
}

// binRetention is how long a note stays in the bin before EmptyBin deletes
// it for good.
const binRetention = 30 * 24 * time.Hour

// OldBinNotes returns the IDs of the learner's notes that have been in the
// bin longer than binRetention.
func (l *Learner) OldBinNotes(ctx context.Context, now time.Time) ([]string, error) {
	rows, err := l.as.Table(NotesTable).List(ctx, &interlude.ListOptions{
		Filters: []interlude.Filter{{Column: "deleted_at", Op: interlude.OpLt, Value: now.Add(-binRetention).UTC().Format(time.RFC3339)}},
		Limit:   100,
	})
	if err != nil {
		return nil, err
	}
	ids := make([]string, len(rows))
	for i, r := range rows {
		ids[i] = str(r["id"])
	}
	return ids, nil
}
