// Package store is Qono's data on Interlude: the tables, their columns and
// access rules, and typed reads and writes of their rows.
//
// Every table belongs to one learner through owner_id, and its access rules
// say only that learner may read or write their rows. The study service
// writes rows as the learner (interlude.Client.AsUser), so those rules hold
// for the server too; the API key is used only where the rules cannot express
// the operation (bulk deletes, and reading a file's owner before using it).
package store

import interlude "github.com/quinnn-labs/interlude-go"

// Table names.
const (
	DecksTable       = "decks"
	CardsTable       = "cards"
	QuestionsTable   = "questions"
	ReviewsTable     = "reviews"
	GenerationsTable = "generations"
)

// Deck statuses. A deck is "building" while its cards are written and
// "ready" once every card and question is in. The app lists only ready decks,
// so a generation that fails halfway never shows a half-made deck.
const (
	StatusBuilding = "building"
	StatusReady    = "ready"
)

// TableSpec is a table's columns and who may touch its rows.
type TableSpec struct {
	Name    string
	Columns []interlude.Column
	Access  interlude.AccessRules
}

// ownerOnly lets a learner read, write and delete their own rows, and nobody
// else's.
var ownerOnly = interlude.AccessRules{
	OwnerColumn: "owner_id",
	Select:      interlude.AccessOwner,
	Insert:      interlude.AccessOwner,
	Update:      interlude.AccessOwner,
	Delete:      interlude.AccessOwner,
}

// Schema is every table Qono uses. cmd/setup creates it; running it again
// adds what is missing and changes nothing else.
var Schema = []TableSpec{
	{
		Name: DecksTable,
		Columns: []interlude.Column{
			{Name: "owner_id", Type: "uuid", NotNull: true},
			{Name: "title", Type: "text", NotNull: true},
			{Name: "subject", Type: "text"},
			{Name: "summary", Type: "text"},
			// source_kind is "text" (pasted notes) or "photo" (a page photo
			// in storage, named by source_file_id).
			{Name: "source_kind", Type: "text", NotNull: true},
			{Name: "source_text", Type: "text"},
			{Name: "source_file_id", Type: "text"},
			{Name: "card_count", Type: "integer", NotNull: true, Default: 0},
			{Name: "question_count", Type: "integer", NotNull: true, Default: 0},
			// generator names what wrote the cards: a Claude model ID, or
			// "offline" for the built-in generator used without an AI key.
			{Name: "generator", Type: "text", NotNull: true},
			{Name: "status", Type: "text", NotNull: true, Default: StatusBuilding},
		},
		Access: ownerOnly,
	},
	{
		Name: CardsTable,
		Columns: []interlude.Column{
			{Name: "owner_id", Type: "uuid", NotNull: true},
			{Name: "deck_id", Type: "uuid", NotNull: true},
			{Name: "position", Type: "integer", NotNull: true},
			{Name: "front", Type: "text", NotNull: true},
			{Name: "back", Type: "text", NotNull: true},
			// Spaced repetition state; see package srs.
			{Name: "due_at", Type: "timestamptz", NotNull: true},
			{Name: "interval_days", Type: "integer", NotNull: true, Default: 0},
			{Name: "ease", Type: "numeric", NotNull: true, Default: 2.5},
			{Name: "reps", Type: "integer", NotNull: true, Default: 0},
			{Name: "lapses", Type: "integer", NotNull: true, Default: 0},
			{Name: "last_reviewed_at", Type: "timestamptz"},
		},
		Access: ownerOnly,
	},
	{
		Name: QuestionsTable,
		Columns: []interlude.Column{
			{Name: "owner_id", Type: "uuid", NotNull: true},
			{Name: "deck_id", Type: "uuid", NotNull: true},
			{Name: "position", Type: "integer", NotNull: true},
			{Name: "prompt", Type: "text", NotNull: true},
			// choices is a JSON array of strings; answer_index points into it.
			{Name: "choices", Type: "jsonb", NotNull: true},
			{Name: "answer_index", Type: "integer", NotNull: true},
			{Name: "explanation", Type: "text"},
		},
		Access: ownerOnly,
	},
	{
		// reviews is an append-only log of every grade a learner gives a
		// card. The app reads it for streaks and history.
		Name: ReviewsTable,
		Columns: []interlude.Column{
			{Name: "owner_id", Type: "uuid", NotNull: true},
			{Name: "deck_id", Type: "uuid", NotNull: true},
			{Name: "card_id", Type: "uuid", NotNull: true},
			{Name: "grade", Type: "text", NotNull: true},
			{Name: "interval_days", Type: "integer", NotNull: true},
		},
		Access: interlude.AccessRules{
			OwnerColumn: "owner_id",
			Select:      interlude.AccessOwner,
			Insert:      interlude.AccessOwner,
			Update:      interlude.AccessNone,
			Delete:      interlude.AccessOwner,
		},
	},
	{
		// generations logs every AI request a learner makes, for the daily
		// limit. Learners can neither change nor delete it, so deleting a
		// deck does not hand its generation back.
		Name: GenerationsTable,
		Columns: []interlude.Column{
			{Name: "owner_id", Type: "uuid", NotNull: true},
			{Name: "kind", Type: "text", NotNull: true}, // "deck" or "explain"
		},
		Access: interlude.AccessRules{
			OwnerColumn: "owner_id",
			Select:      interlude.AccessOwner,
			Insert:      interlude.AccessOwner,
			Update:      interlude.AccessNone,
			Delete:      interlude.AccessNone,
		},
	},
}

// PhotoTypes are the image types a learner may upload as notes. They are the
// types Claude reads.
var PhotoTypes = []string{"image/jpeg", "image/png", "image/webp", "image/gif"}

// MaxPhotoBytes is the largest page photo, which is also the largest image
// Claude accepts.
const MaxPhotoBytes = 5 << 20
