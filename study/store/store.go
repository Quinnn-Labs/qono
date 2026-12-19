package store

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"slices"
	"strconv"
	"sync"
	"time"

	interlude "github.com/quinnn-labs/interlude-go"

	"encore.app/study/srs"
)

// ErrNotFound means the row does not exist or belongs to someone else. The
// access rules make the two look the same, which is what the app should see.
var ErrNotFound = errors.New("not found")

// Store reaches Qono's tables on Interlude.
type Store struct {
	server *interlude.Client
}

// New returns a Store. The client needs the project ID, the publishable key
// (to act as learners) and the API key (for the few server-only operations).
func New(client *interlude.Client) *Store {
	return &Store{server: client}
}

// Learner is the data plane as one signed-in learner: every read and write
// goes through the tables' access rules with their token.
type Learner struct {
	ID string
	as *interlude.UserScope
	s  *Store
}

// As acts as the learner the token belongs to. id must be that learner's ID,
// as the auth handler resolved it; it fills owner columns.
func (s *Store) As(id, token string) *Learner {
	return &Learner{ID: id, as: s.server.AsUser(token), s: s}
}

// ---- Decks ----

// Deck is a stored deck.
type Deck struct {
	ID            string
	Title         string
	Subject       string
	Summary       string
	SourceKind    string
	SourceFileID  string
	CardCount     int
	QuestionCount int
	Generator     string
	Status        string
	CreatedAt     time.Time
}

// NewDeck is a deck about to be written.
type NewDeck struct {
	Title, Subject, Summary string
	SourceKind              string // "text" or "photo"
	SourceText              string
	SourceFileID            string
	Generator               string
	NoteID                  string
	SubjectID               string
}

// Generation kinds, as logged in the generations table.
const (
	GenerateDeck        = "deck"
	GenerateExplain     = "explain"
	GenerateGuide       = "guide"
	GenerateAsk         = "ask"
	GenerateQuiz        = "quiz"
	GenerateHandwriting = "handwriting"
	GenerateTranscribe  = "transcribe"
)

// ClaimGeneration records that the learner asked for an AI generation,
// taking slot n of the kind's allowance for day (as 2006-01-02, UTC). It
// reports false when another request already took that slot. It is written
// before the generation runs, so a request that fails still counts. It is
// written with the API key, as learners cannot insert generations (see the
// table's access rules), always with the learner as owner.
func (l *Learner) ClaimGeneration(ctx context.Context, kind, day string, n int) (bool, error) {
	return claim(ctx, l.s.server.Table(GenerationsTable), l.ID, kind, day, n)
}

// claim inserts a generation in its slot, reporting false if the slot is
// taken: the slot column is unique, so Interlude refuses a second row in it.
func claim(ctx context.Context, t *interlude.Table, ownerID, kind, day string, n int) (bool, error) {
	_, err := t.Insert(ctx, interlude.Row{
		"owner_id": ownerID,
		"kind":     kind,
		"slot":     fmt.Sprintf("%s/%s/%s/%d", ownerID, kind, day, n),
	})
	var ie *interlude.Error
	if errors.As(err, &ie) && ie.StatusCode == http.StatusConflict {
		return false, nil
	}
	return err == nil, err
}

// GenerationsSince counts the learner's generations of a kind at or after t.
// Deleting decks does not lower it.
func (l *Learner) GenerationsSince(ctx context.Context, kind string, t time.Time) (int, error) {
	sum, err := l.as.Table(GenerationsTable).Summarize(ctx, &interlude.SummarizeOptions{
		Filters: []interlude.Filter{
			{Column: "kind", Op: interlude.OpEq, Value: kind},
			{Column: "created_at", Op: interlude.OpGte, Value: t.UTC().Format(time.RFC3339)},
		},
	})
	if err != nil {
		return 0, err
	}
	if len(sum.Groups) == 0 {
		return 0, nil
	}
	return toInt(sum.Groups[0].Value), nil
}

// CreateDeck writes a deck in the building state.
func (l *Learner) CreateDeck(ctx context.Context, d NewDeck) (*Deck, error) {
	row, err := l.as.Table(DecksTable).Insert(ctx, interlude.Row{
		"owner_id":       l.ID,
		"title":          d.Title,
		"subject":        d.Subject,
		"summary":        d.Summary,
		"source_kind":    d.SourceKind,
		"source_text":    nullIfEmpty(d.SourceText),
		"source_file_id": nullIfEmpty(d.SourceFileID),
		"generator":      d.Generator,
		"status":         StatusBuilding,
		"note_id":        nullIfEmpty(d.NoteID),
		"subject_id":     nullIfEmpty(d.SubjectID),
	})
	if err != nil {
		return nil, err
	}
	return deckFrom(row), nil
}

// MarkReady records the deck's counts and shows it in the app.
func (l *Learner) MarkReady(ctx context.Context, deckID string, cards, questions int) (*Deck, error) {
	row, err := l.as.Table(DecksTable).Update(ctx, deckID, interlude.Row{
		"card_count":     cards,
		"question_count": questions,
		"status":         StatusReady,
	})
	if err != nil {
		return nil, notFound(err)
	}
	return deckFrom(row), nil
}

// Deck reads one of the learner's decks.
func (l *Learner) Deck(ctx context.Context, id string) (*Deck, error) {
	row, err := l.as.Table(DecksTable).Get(ctx, id)
	if err != nil {
		return nil, notFound(err)
	}
	return deckFrom(row), nil
}

// ---- Cards and questions ----

// Card is a stored flashcard.
type Card struct {
	ID       string
	DeckID   string
	Position int
	Front    string
	Back     string
	State    srs.State
}

// NewCard and NewQuestion are written by AddContent.
type NewCard struct{ Front, Back string }

// NewQuestion is a multiple-choice question about to be written.
type NewQuestion struct {
	Prompt      string
	Choices     []string
	AnswerIndex int
	Explanation string
}

// writeConcurrency bounds parallel inserts. Interlude has no batch insert,
// so a deck's rows go one request each, a few at a time.
const writeConcurrency = 6

// AddContent writes a deck's cards, due now, and its questions.
func (l *Learner) AddContent(ctx context.Context, deckID string, cards []NewCard, questions []NewQuestion, now time.Time) error {
	rows := make([]func() error, 0, len(cards)+len(questions))
	fresh := srs.New(now)
	for i, c := range cards {
		row := interlude.Row{
			"owner_id": l.ID, "deck_id": deckID, "position": i,
			"front": c.Front, "back": c.Back,
			"due_at":        fresh.DueAt.UTC().Format(time.RFC3339),
			"interval_days": fresh.IntervalDays, "ease": fresh.Ease,
		}
		rows = append(rows, func() error { _, err := l.as.Table(CardsTable).Insert(ctx, row); return err })
	}
	for i, q := range questions {
		row := interlude.Row{
			"owner_id": l.ID, "deck_id": deckID, "position": i,
			"prompt": q.Prompt, "choices": q.Choices, "answer_index": q.AnswerIndex,
			"explanation": nullIfEmpty(q.Explanation),
		}
		rows = append(rows, func() error { _, err := l.as.Table(QuestionsTable).Insert(ctx, row); return err })
	}
	return runBounded(ctx, writeConcurrency, rows)
}

// Card reads one of the learner's cards.
func (l *Learner) Card(ctx context.Context, id string) (*Card, error) {
	row, err := l.as.Table(CardsTable).Get(ctx, id)
	if err != nil {
		return nil, notFound(err)
	}
	return cardFrom(row), nil
}

// Reschedule stores a card's new review state and logs the review.
func (l *Learner) Reschedule(ctx context.Context, c *Card, grade srs.Grade, next srs.State, now time.Time) (*Card, error) {
	row, err := l.as.Table(CardsTable).Update(ctx, c.ID, interlude.Row{
		"due_at":           next.DueAt.UTC().Format(time.RFC3339),
		"interval_days":    next.IntervalDays,
		"ease":             next.Ease,
		"reps":             next.Reps,
		"lapses":           next.Lapses,
		"last_reviewed_at": now.UTC().Format(time.RFC3339),
	})
	if err != nil {
		return nil, notFound(err)
	}
	if _, err := l.as.Table(ReviewsTable).Insert(ctx, interlude.Row{
		"owner_id": l.ID, "deck_id": c.DeckID, "card_id": c.ID,
		"grade": string(grade), "interval_days": next.IntervalDays,
	}); err != nil {
		return nil, fmt.Errorf("logging the review: %w", err)
	}
	return cardFrom(row), nil
}

// ---- Deleting ----

// DeleteDeck deletes one of the learner's decks and everything in it.
//
// End users may not delete many rows at once, so after checking, as the
// learner, that the deck is theirs, the cards, questions and reviews are
// deleted with the API key, filtered to this deck and this owner, and only
// if the filter matches exactly as many rows as were just counted. The deck
// row goes last, so a failure partway leaves a deck the learner can delete
// again rather than orphaned rows.
func (l *Learner) DeleteDeck(ctx context.Context, deckID string) error {
	if _, err := l.Deck(ctx, deckID); err != nil {
		return err
	}
	for _, table := range []string{ReviewsTable, QuestionsTable, CardsTable} {
		if err := l.deleteMine(ctx, table, "deck_id", deckID); err != nil {
			return err
		}
	}
	return notFound(l.as.Table(DecksTable).Delete(ctx, deckID))
}

// deleteMine deletes the learner's rows in table whose column equals value.
//
// End users may not delete many rows at once, so this uses the API key,
// always filtered to the learner as owner, and deletes only if the filter
// matches exactly as many rows as it just counted. Callers check, as the
// learner, that the parent row is theirs first.
func (l *Learner) deleteMine(ctx context.Context, table, column, value string) error {
	mine := []interlude.Filter{
		{Column: column, Op: interlude.OpEq, Value: value},
		{Column: "owner_id", Op: interlude.OpEq, Value: l.ID},
	}
	t := l.s.server.Table(table)
	n, err := count(ctx, t, mine)
	if err != nil {
		return fmt.Errorf("counting %s: %w", table, err)
	}
	if n == 0 {
		return nil
	}
	if _, err := t.DeleteMatching(ctx, interlude.MatchingOptions{Filters: mine, Expected: n}); err != nil {
		return fmt.Errorf("deleting %s: %w", table, err)
	}
	return nil
}

func count(ctx context.Context, t *interlude.Table, filters []interlude.Filter) (int, error) {
	sum, err := t.Summarize(ctx, &interlude.SummarizeOptions{Filters: filters})
	if err != nil {
		return 0, err
	}
	if len(sum.Groups) == 0 {
		return 0, nil
	}
	return toInt(sum.Groups[0].Value), nil
}

// ---- Files ----

// File is a file a learner uploaded: a page photo, a lecture recording or a
// document to import.
type File struct {
	Name        string
	ContentType string
	Bytes       []byte
}

// ErrNotAPhoto means the file is not an image Qono can read, or is too big.
var ErrNotAPhoto = errors.New("the file is not a page photo Qono can read")

// ErrNotADocument means the file is not a PDF or PowerPoint deck, or is too
// big.
var ErrNotADocument = errors.New("the file is not a document Qono can import")

// ErrNotARecording means the file is not audio Qono can transcribe, or is
// too big.
var ErrNotARecording = errors.New("the file is not a recording Qono can transcribe")

// Photo fetches a page photo the learner uploaded.
func (l *Learner) Photo(ctx context.Context, fileID string) (*File, error) {
	return l.file(ctx, fileID, PhotoTypes, MaxPhotoBytes, ErrNotAPhoto)
}

// Recording fetches a lecture recording the learner uploaded.
func (l *Learner) Recording(ctx context.Context, fileID string) (*File, error) {
	return l.file(ctx, fileID, AudioTypes, MaxAudioBytes, ErrNotARecording)
}

// Document fetches a PDF or PowerPoint deck the learner uploaded to import.
func (l *Learner) Document(ctx context.Context, fileID string) (*File, error) {
	return l.file(ctx, fileID, DocumentTypes, MaxDocumentBytes, ErrNotADocument)
}

// DeleteFile deletes a file the learner uploaded, once Qono has what it
// needs from it. A file that is already gone, or is not theirs, is left
// alone.
func (l *Learner) DeleteFile(ctx context.Context, fileID string) error {
	return l.deleteFile(ctx, fileID)
}

// file fetches a file the learner uploaded. Another learner's file is
// refused as ErrNotFound: the API key reaches every file in the project, so
// ownership is checked here, against the uploader Interlude recorded.
func (l *Learner) file(ctx context.Context, fileID string, types []string, max int64, wrong error) (*File, error) {
	obj, err := l.s.server.Storage.Get(ctx, fileID)
	if err != nil {
		return nil, notFound(err)
	}
	if obj.EndUserID != l.ID {
		return nil, ErrNotFound
	}
	if !slices.Contains(types, obj.ContentType) || obj.SizeBytes > max {
		return nil, wrong
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, obj.DownloadURL, nil)
	if err != nil {
		return nil, err
	}
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		return nil, fmt.Errorf("downloading the file: %w", err)
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("downloading the file: status %d", res.StatusCode)
	}
	body, err := io.ReadAll(io.LimitReader(res.Body, max+1))
	if err != nil {
		return nil, fmt.Errorf("downloading the file: %w", err)
	}
	if int64(len(body)) > max {
		return nil, wrong
	}
	return &File{Name: obj.FileName, ContentType: obj.ContentType, Bytes: body}, nil
}

// deleteFile deletes a file the learner uploaded. A file that is already
// gone, or is not theirs, is left alone.
func (l *Learner) deleteFile(ctx context.Context, fileID string) error {
	obj, err := l.s.server.Storage.Get(ctx, fileID)
	if err != nil {
		if errors.Is(notFound(err), ErrNotFound) {
			return nil
		}
		return err
	}
	if obj.EndUserID != l.ID {
		return nil
	}
	return l.s.server.Storage.Delete(ctx, fileID)
}

// ---- Rows to types ----

func deckFrom(r interlude.Row) *Deck {
	return &Deck{
		ID:            str(r["id"]),
		Title:         str(r["title"]),
		Subject:       str(r["subject"]),
		Summary:       str(r["summary"]),
		SourceKind:    str(r["source_kind"]),
		SourceFileID:  str(r["source_file_id"]),
		CardCount:     toInt(r["card_count"]),
		QuestionCount: toInt(r["question_count"]),
		Generator:     str(r["generator"]),
		Status:        str(r["status"]),
		CreatedAt:     toTime(r["created_at"]),
	}
}

func cardFrom(r interlude.Row) *Card {
	return &Card{
		ID:       str(r["id"]),
		DeckID:   str(r["deck_id"]),
		Position: toInt(r["position"]),
		Front:    str(r["front"]),
		Back:     str(r["back"]),
		State: srs.State{
			IntervalDays: toInt(r["interval_days"]),
			Ease:         toFloat(r["ease"]),
			Reps:         toInt(r["reps"]),
			Lapses:       toInt(r["lapses"]),
			DueAt:        toTime(r["due_at"]),
		},
	}
}

func str(v any) string {
	s, _ := v.(string)
	return s
}

func toInt(v any) int {
	switch n := v.(type) {
	case json.Number:
		i, err := n.Int64()
		if err != nil {
			f, _ := n.Float64()
			return int(f)
		}
		return int(i)
	case string:
		i, _ := strconv.Atoi(n)
		return i
	case float64:
		return int(n)
	}
	return 0
}

func toFloat(v any) float64 {
	switch n := v.(type) {
	case json.Number:
		f, _ := n.Float64()
		return f
	case string: // numeric columns may arrive as strings to keep precision
		f, _ := strconv.ParseFloat(n, 64)
		return f
	case float64:
		return n
	}
	return 0
}

func toTime(v any) time.Time {
	t, _ := time.Parse(time.RFC3339Nano, str(v))
	return t
}

func nullIfEmpty(s string) any {
	if s == "" {
		return nil
	}
	return s
}

// notFound turns Interlude's "no such row" and "not yours" into ErrNotFound.
func notFound(err error) error {
	var ie *interlude.Error
	if errors.As(err, &ie) && (ie.StatusCode == http.StatusNotFound || ie.Code == "row_forbidden" || ie.Code == "storage_object_not_found") {
		return ErrNotFound
	}
	return err
}

// runBounded runs fns with at most n at a time and returns the first error.
// After an error, functions not yet started are skipped.
func runBounded(ctx context.Context, n int, fns []func() error) error {
	ctx, cancel := context.WithCancel(ctx)
	defer cancel()
	var (
		wg    sync.WaitGroup
		once  sync.Once
		first error
		slots = make(chan struct{}, n)
	)
	for _, fn := range fns {
		select {
		case slots <- struct{}{}:
		case <-ctx.Done():
		}
		if ctx.Err() != nil {
			break
		}
		wg.Add(1)
		go func() {
			defer wg.Done()
			defer func() { <-slots }()
			if err := fn(); err != nil {
				once.Do(func() { first = err; cancel() })
			}
		}()
	}
	wg.Wait()
	if first != nil {
		return first
	}
	return ctx.Err()
}
