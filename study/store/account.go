package store

import (
	"context"
	"errors"
	"fmt"
	"time"

	interlude "github.com/quinnn-labs/interlude-go"
)

// eraseBatch is about how many rows one bulk delete takes: Interlude refuses
// more than 10,000 at once, and a batch runs over by the rows that share its
// last row's created_at.
const eraseBatch = 5000

// listPage is how many rows one read of a table asks for.
const listPage = 1000

// eraseLast are the tables cleared after the others: ones that can still be
// written while an account is being erased, by the ink webhook and by the
// app checking in.
var eraseLast = []string{InkReadsTable, DevicesTable}

// Erase deletes everything Qono keeps for the learner: their files, the
// covers made for their documents, and their rows in every table. The
// learner's login is not Qono's to delete: the app does that next, through
// the Interlude SDK, which leaves files and rows to us.
//
// The one thing kept is today's generations (rows since today, the start of
// the UTC day), which hold no content. Without them, erasing an account and
// carrying on with it would refill the day's AI allowance.
//
// It uses the API key, always filtered to the learner. It is safe to repeat:
// a failure partway is finished by calling it again.
func (l *Learner) Erase(ctx context.Context, today time.Time) error {
	if l.ID == "" {
		return errors.New("erasing an account needs a learner")
	}
	// Covers first: only the learner's sources say which covers are theirs.
	if err := l.eraseCovers(ctx); err != nil {
		return fmt.Errorf("deleting covers: %w", err)
	}
	if err := l.eraseFiles(ctx); err != nil {
		return fmt.Errorf("deleting files: %w", err)
	}
	for _, table := range eraseOrder() {
		var also []interlude.Filter
		if table == GenerationsTable {
			also = append(also, interlude.Filter{Column: "created_at", Op: interlude.OpLt, Value: today.UTC().Format(time.RFC3339)})
		}
		if err := l.eraseRows(ctx, table, also...); err != nil {
			return fmt.Errorf("deleting %s: %w", table, err)
		}
	}
	return nil
}

// eraseOrder is every table in Schema, so a table added later is erased too.
func eraseOrder() []string {
	last := map[string]bool{}
	for _, t := range eraseLast {
		last[t] = true
	}
	var tables []string
	for _, spec := range Schema {
		if !last[spec.Name] {
			tables = append(tables, spec.Name)
		}
	}
	return append(tables, eraseLast...)
}

// eraseCovers deletes the covers of the learner's documents. The server
// uploaded them, so they name no learner. Learners can write cover_file_id
// themselves, so a file that some learner uploaded is left alone here:
// eraseFiles deletes the ones that are theirs.
func (l *Learner) eraseCovers(ctx context.Context) error {
	for offset := 0; ; offset += listPage {
		page, err := l.s.server.Table(SourcesTable).Page(ctx, &interlude.ListOptions{
			Filters: []interlude.Filter{{Column: "owner_id", Op: interlude.OpEq, Value: l.ID}},
			OrderBy: "created_at", Order: "ASC", Limit: listPage, Offset: offset,
		})
		if err != nil {
			return err
		}
		for _, row := range page.Rows {
			id := str(row["cover_file_id"])
			if id == "" {
				continue
			}
			obj, err := l.s.server.Storage.Get(ctx, id)
			if errors.Is(notFound(err), ErrNotFound) {
				continue
			}
			if err != nil {
				return err
			}
			if obj.EndUserID != "" {
				continue
			}
			if err := l.s.server.Storage.Delete(ctx, id); err != nil && !errors.Is(notFound(err), ErrNotFound) {
				return err
			}
		}
		if !page.HasMore {
			return nil
		}
	}
}

// eraseFiles deletes every file the learner uploaded. It goes by the uploader
// Interlude recorded, not by what rows name, so files left behind by a failed
// import go too.
func (l *Learner) eraseFiles(ctx context.Context) error {
	files, err := l.s.server.Storage.List(ctx)
	if err != nil {
		return err
	}
	var deletes []func() error
	for _, f := range files {
		if f.EndUserID != l.ID {
			continue
		}
		deletes = append(deletes, func() error {
			if err := l.s.server.Storage.Delete(ctx, f.ID); err != nil && !errors.Is(notFound(err), ErrNotFound) {
				return err
			}
			return nil
		})
	}
	return runBounded(ctx, 4, deletes)
}

// eraseRows deletes the learner's rows in a table, oldest first, a batch at a
// time.
func (l *Learner) eraseRows(ctx context.Context, table string, also ...interlude.Filter) error {
	t := l.s.server.Table(table)
	mine := append([]interlude.Filter{{Column: "owner_id", Op: interlude.OpEq, Value: l.ID}}, also...)
	misses := 0
	for {
		n, err := count(ctx, t, mine)
		if err != nil {
			return err
		}
		if n == 0 {
			return nil
		}
		batch := mine
		if n > eraseBatch {
			edge, err := t.List(ctx, &interlude.ListOptions{
				Filters: mine, OrderBy: "created_at", Order: "ASC", Limit: 1, Offset: eraseBatch - 1,
			})
			if err != nil {
				return err
			}
			if len(edge) == 0 {
				continue // rows went since the count
			}
			batch = append(append([]interlude.Filter{}, mine...),
				interlude.Filter{Column: "created_at", Op: interlude.OpLte, Value: str(edge[0]["created_at"])})
			if n, err = count(ctx, t, batch); err != nil {
				return err
			}
			if n == 0 {
				return errors.New("a batch matched no rows")
			}
		}
		_, err = t.DeleteMatching(ctx, interlude.MatchingOptions{Filters: batch, Expected: n})
		var ie *interlude.Error
		if errors.As(err, &ie) && ie.Code == "row_count_mismatch" && misses < 3 {
			misses++ // a row came or went since the count: count again
			continue
		}
		if err != nil {
			return err
		}
	}
}
