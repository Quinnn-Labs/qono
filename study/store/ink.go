package store

import (
	"context"
	"encoding/json"
	"errors"
	"time"

	interlude "github.com/quinnn-labs/interlude-go"

	"encore.app/study/ink"
)

// Reading handwriting without the app. Interlude sends each change to a
// note's pages to the server (a webhook); the server records when the note's
// ink last changed, and a job reads the notes nobody has written in for a
// while. These run with no learner signed in, so every call here uses the
// API key, filtered to the note's owner.
//
// ink_reads keeps, per note, changed_at (the newest page change seen),
// read_at (when the last read began) and due (changed after that read).
// Updates are read-then-write, not atomic: two at once can at worst cost one
// extra read, or skip one that the app's own read on close still makes.

// Owner is a learner the server acts for with the API key, filtered to their
// rows, when no learner is signed in.
type Owner struct {
	ID string
	s  *Store
}

// Owner acts for the learner with this ID.
func (s *Store) Owner(id string) *Owner {
	return &Owner{ID: id, s: s}
}

func (o *Owner) mine(filters ...interlude.Filter) []interlude.Filter {
	return append(filters, interlude.Filter{Column: "owner_id", Op: interlude.OpEq, Value: o.ID})
}

// PageChanged records a change to a page that Interlude sent. record is the
// page row; when Interlude truncated it, only its id is set and the page is
// read again.
func (s *Store) PageChanged(ctx context.Context, record interlude.Row, truncated bool) error {
	if truncated {
		row, err := s.server.Table(PagesTable).Get(ctx, str(record["id"]))
		if errors.Is(notFound(err), ErrNotFound) {
			return nil // deleted since
		}
		if err != nil {
			return err
		}
		record = row
	}
	owner, note, at := str(record["owner_id"]), str(record["note_id"]), toTime(record["updated_at"])
	if owner == "" || note == "" || at.IsZero() {
		return nil
	}
	return s.Owner(owner).InkChanged(ctx, note, at)
}

// inkState is a note's ink_reads row.
type inkState struct {
	id                string
	changedAt, readAt time.Time
}

// inkState reads the note's row, or nil if it has none.
func (o *Owner) inkState(ctx context.Context, noteID string) (*inkState, error) {
	rows, err := o.s.server.Table(InkReadsTable).List(ctx, &interlude.ListOptions{
		Filters: o.mine(interlude.Filter{Column: "note_id", Op: interlude.OpEq, Value: noteID}),
		Limit:   1,
	})
	if err != nil || len(rows) == 0 {
		return nil, err
	}
	r := rows[0]
	return &inkState{id: str(r["id"]), changedAt: toTime(r["changed_at"]), readAt: toTime(r["read_at"])}, nil
}

// setInk updates the note's row, creating it first if it has none. change
// gets the row as it stands (nil when new) and returns the columns to set,
// or nil to leave it.
func (o *Owner) setInk(ctx context.Context, noteID string, change func(*inkState) interlude.Row) error {
	t := o.s.server.Table(InkReadsTable)
	st, err := o.inkState(ctx, noteID)
	if err != nil {
		return err
	}
	if st == nil {
		row := change(nil)
		row["owner_id"], row["note_id"] = o.ID, noteID
		_, err := t.Insert(ctx, row)
		if err == nil {
			return nil
		}
		// note_id is unique: another request may have made the row first.
		if st, _ = o.inkState(ctx, noteID); st == nil {
			return err
		}
	}
	row := change(st)
	if row == nil {
		return nil
	}
	_, err = t.Update(ctx, st.id, row)
	return err
}

func stamp(t time.Time) string {
	return t.UTC().Format(time.RFC3339Nano)
}

// InkChanged records that the note's ink changed at at. It is due a read
// unless a read began after the change.
func (o *Owner) InkChanged(ctx context.Context, noteID string, at time.Time) error {
	return o.setInk(ctx, noteID, func(st *inkState) interlude.Row {
		if st == nil {
			return interlude.Row{"changed_at": stamp(at), "due": true}
		}
		if !at.After(st.changedAt) {
			return nil // a retry, or an older change arriving late
		}
		return interlude.Row{"changed_at": stamp(at), "due": st.readAt.IsZero() || at.After(st.readAt)}
	})
}

// InkRead records that a read of the note began at at: what the read saw is
// no longer due, but a change after at still is.
func (o *Owner) InkRead(ctx context.Context, noteID string, at time.Time) error {
	return o.setInk(ctx, noteID, func(st *inkState) interlude.Row {
		if st == nil {
			return interlude.Row{"read_at": stamp(at), "due": false}
		}
		if !st.readAt.IsZero() && !at.After(st.readAt) {
			return nil
		}
		return interlude.Row{"read_at": stamp(at), "due": st.changedAt.After(at)}
	})
}

// DueInk is a note whose ink is due a read.
type DueInk struct {
	OwnerID, NoteID string
}

// DueInk lists up to limit notes, across learners, due a read whose ink has
// not changed since quietSince, longest-waiting first.
func (s *Store) DueInk(ctx context.Context, quietSince time.Time, limit int) ([]DueInk, error) {
	rows, err := s.server.Table(InkReadsTable).List(ctx, &interlude.ListOptions{
		Filters: []interlude.Filter{
			{Column: "due", Op: interlude.OpEq, Value: true},
			{Column: "changed_at", Op: interlude.OpLt, Value: stamp(quietSince)},
		},
		OrderBy: "changed_at",
		Order:   "ASC",
		Limit:   limit,
	})
	if err != nil {
		return nil, err
	}
	out := make([]DueInk, len(rows))
	for i, r := range rows {
		out[i] = DueInk{OwnerID: str(r["owner_id"]), NoteID: str(r["note_id"])}
	}
	return out, nil
}

// Note reads one of the owner's notes.
func (o *Owner) Note(ctx context.Context, id string) (*Note, error) {
	row, err := o.s.server.Table(NotesTable).Get(ctx, id)
	if err != nil {
		return nil, notFound(err)
	}
	if str(row["owner_id"]) != o.ID {
		return nil, ErrNotFound
	}
	return noteFrom(row), nil
}

// maxPagesRead caps the pages read from one note.
const maxPagesRead = 100

// Pages reads a handwritten note's pages, in order.
func (o *Owner) Pages(ctx context.Context, noteID string) ([]ink.Page, error) {
	rows, err := o.s.server.Table(PagesTable).List(ctx, &interlude.ListOptions{
		Filters: o.mine(interlude.Filter{Column: "note_id", Op: interlude.OpEq, Value: noteID}),
		OrderBy: "position",
		Order:   "ASC",
		Limit:   maxPagesRead,
	})
	if err != nil {
		return nil, err
	}
	pages := make([]ink.Page, 0, len(rows))
	for _, r := range rows {
		p := ink.Page{Width: toInt(r["width"]), Height: toInt(r["height"])}
		// strokes arrives decoded; one that doesn't fit the app's shape is
		// left blank rather than failing the note.
		if raw, err := json.Marshal(r["strokes"]); err == nil {
			_ = json.Unmarshal(raw, &p.Strokes)
		}
		pages = append(pages, p)
	}
	return pages, nil
}

// SetText stores a note's read words and what read them.
func (o *Owner) SetText(ctx context.Context, noteID, text, by string) error {
	_, err := o.s.server.Table(NotesTable).UpdateMatching(ctx, interlude.Row{"text": text, "text_by": by}, interlude.MatchingOptions{
		Filters:  o.mine(interlude.Filter{Column: "id", Op: interlude.OpEq, Value: noteID}),
		Expected: 1,
	})
	var ie *interlude.Error
	if errors.As(err, &ie) {
		if _, _, ok := ie.RowCountMismatch(); ok {
			return ErrNotFound // deleted since
		}
	}
	return err
}

// LogGeneration records an AI generation for the owner, as
// Learner.LogGeneration does.
func (o *Owner) LogGeneration(ctx context.Context, kind string) error {
	_, err := o.s.server.Table(GenerationsTable).Insert(ctx, interlude.Row{"owner_id": o.ID, "kind": kind})
	return err
}

// GenerationsSince counts the owner's generations of a kind at or after t.
func (o *Owner) GenerationsSince(ctx context.Context, kind string, t time.Time) (int, error) {
	return count(ctx, o.s.server.Table(GenerationsTable), o.mine(
		interlude.Filter{Column: "kind", Op: interlude.OpEq, Value: kind},
		interlude.Filter{Column: "created_at", Op: interlude.OpGte, Value: stamp(t)},
	))
}
