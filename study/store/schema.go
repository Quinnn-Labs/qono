// Package store is Qono's data on Interlude: the tables, their columns and
// access rules, and typed reads and writes of their rows.
//
// Notes are the heart of it. A note is typed (blocks of text), handwritten
// (pages of ink strokes in note_pages) or a lecture (a recording in storage).
// Each keeps its words in notes.text, typed or transcribed, which is what the
// AI reads to make decks and study guides and to answer questions.
//
// Every table belongs to one learner through owner_id, and its access rules
// say only that learner may read or write their rows. The study service
// writes rows as the learner (interlude.Client.AsUser), so those rules hold
// for the server too; the API key is used only where the rules cannot express
// the operation (bulk deletes, and reading a file's owner before using it).
package store

import (
	interlude "github.com/quinnn-labs/interlude-go"

	"encore.app/study/document"
)

// Table names.
const (
	DecksTable       = "decks"
	CardsTable       = "cards"
	QuestionsTable   = "questions"
	ReviewsTable     = "reviews"
	GenerationsTable = "generations"
	NotesTable       = "notes"
	PagesTable       = "note_pages"
	MessagesTable    = "messages"
	SubjectsTable    = "subjects"
	PrefsTable       = "preferences"
	DevicesTable     = "devices"
	QuizzesTable     = "quizzes"
	InkReadsTable    = "ink_reads"
	SourcesTable     = "sources"
	PassagesTable    = "source_passages"
)

// Note kinds.
const (
	KindTyped       = "typed"
	KindHandwritten = "handwritten"
	KindLecture     = "lecture"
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
		// subjects are the learner's courses or topics. Notes and decks name
		// one through subject_id; deleting a subject leaves them unfiled.
		Name: SubjectsTable,
		Columns: []interlude.Column{
			{Name: "owner_id", Type: "uuid", NotNull: true},
			{Name: "name", Type: "text", NotNull: true},
			// color is one of the app's subject colours, as #RRGGBB.
			{Name: "color", Type: "text", NotNull: true},
			// position orders the subjects on the learner's desk.
			{Name: "position", Type: "integer", NotNull: true, Default: 0},
		},
		Access: ownerOnly,
	},
	{
		// preferences is one row per learner: settings that follow them
		// from device to device. Review reminders are not here; they are
		// scheduled on each device.
		Name: PrefsTable,
		Columns: []interlude.Column{
			// Unique: one row per learner, enforced by the database, so two
			// devices saving at once cannot make a second.
			{Name: "owner_id", Type: "uuid", NotNull: true, Unique: true},
			// daily_goal is how many cards the learner means to review a day.
			{Name: "daily_goal", Type: "integer", NotNull: true, Default: 20},
			// avatar_seed is the DiceBear seed of the face the learner picked;
			// null means the default face, seeded from their id.
			{Name: "avatar_seed", Type: "text"},
		},
		Access: ownerOnly,
	},
	{
		// quizzes are multiple-choice quizzes on a subject, written by the AI
		// from its notes and resources. The app records the learner's answers
		// and score when they finish one.
		Name: QuizzesTable,
		Columns: []interlude.Column{
			{Name: "owner_id", Type: "uuid", NotNull: true},
			{Name: "subject_id", Type: "uuid", NotNull: true},
			// questions is a JSON array of {prompt, choices, answer_index,
			// explanation}.
			{Name: "questions", Type: "jsonb", NotNull: true},
			// answers is the learner's choice for each question, in order;
			// null until they finish.
			{Name: "answers", Type: "jsonb"},
			{Name: "score", Type: "integer"},
			{Name: "total", Type: "integer", NotNull: true},
			// made_by names what wrote it: a model ID, or "offline". ("by"
			// alone is a reserved word in SQL.)
			{Name: "made_by", Type: "text", NotNull: true, Default: ""},
			{Name: "finished_at", Type: "timestamptz"},
		},
		Access: ownerOnly,
	},
	{
		// devices are where the learner is signed in, one row per install of
		// the app, so Settings can list them. Each install checks in when it
		// opens and removes its row when it signs out.
		Name: DevicesTable,
		Columns: []interlude.Column{
			{Name: "owner_id", Type: "uuid", NotNull: true},
			// install_id is a random id the install keeps for itself.
			{Name: "install_id", Type: "text", NotNull: true},
			// name is the model, such as "iPhone 12 Pro" or "iPad Air".
			{Name: "name", Type: "text", NotNull: true, Default: ""},
			// kind is phone, tablet, desktop or web.
			{Name: "kind", Type: "text", NotNull: true, Default: ""},
			// os is the system and its version, such as "iOS 18.2".
			{Name: "os", Type: "text", NotNull: true, Default: ""},
			{Name: "last_seen_at", Type: "timestamptz"},
		},
		Access: ownerOnly,
	},
	{
		Name: NotesTable,
		Columns: []interlude.Column{
			{Name: "owner_id", Type: "uuid", NotNull: true},
			{Name: "title", Type: "text", NotNull: true, Default: ""},
			// kind is typed, handwritten or lecture.
			{Name: "kind", Type: "text", NotNull: true},
			// file_id is the document itself, as the learner uploaded it.
			{Name: "file_id", Type: "text"},
			// cover_file_id is the cover it came with, as a JPEG the server
			// stored; null when it has none, and the app draws one.
			{Name: "cover_file_id", Type: "text"},
			// blocks is a typed note's content: a JSON array of blocks
			// (paragraphs, headings, checklists...). See the app's notes code.
			{Name: "blocks", Type: "jsonb"},
			// text is the note's words as plain text: written by the app for a
			// typed note, transcribed by the AI for handwriting and lectures.
			{Name: "text", Type: "text", NotNull: true, Default: ""},
			// text_by names what wrote text: "learner", a model ID, or empty
			// while a handwritten or lecture note is not transcribed yet.
			{Name: "text_by", Type: "text", NotNull: true, Default: ""},
			// guide is the AI's study guide for the note, in Markdown.
			{Name: "guide", Type: "text"},
			{Name: "guide_by", Type: "text"},
			// audio_file_id is a lecture's recording in storage.
			{Name: "audio_file_id", Type: "text"},
			{Name: "duration_seconds", Type: "integer"},
			{Name: "pinned", Type: "boolean", NotNull: true, Default: false},
			// subject_id files the note under one of the learner's subjects,
			// or under none.
			{Name: "subject_id", Type: "uuid"},
			// deleted_at puts a note in the bin; it can be restored until it
			// is deleted for good.
			{Name: "deleted_at", Type: "timestamptz"},
		},
		Access: ownerOnly,
	},
	{
		// note_pages are a handwritten note's pages, one row each, so that
		// listing notes never loads ink.
		Name: PagesTable,
		Columns: []interlude.Column{
			{Name: "owner_id", Type: "uuid", NotNull: true},
			{Name: "note_id", Type: "uuid", NotNull: true},
			{Name: "position", Type: "integer", NotNull: true},
			// strokes is a JSON array of strokes: points with pressure, a
			// colour, a width and a tool. See the app's ink code.
			{Name: "strokes", Type: "jsonb", NotNull: true},
			{Name: "width", Type: "integer", NotNull: true},
			{Name: "height", Type: "integer", NotNull: true},
			// paper is blank, lined, grid or dots.
			{Name: "paper", Type: "text", NotNull: true, Default: "lined"},
		},
		Access: ownerOnly,
	},
	{
		// messages are chats with the AI: about one note (note_id set), one
		// resource the learner is reading (source_id set), or everything.
		Name: MessagesTable,
		Columns: []interlude.Column{
			{Name: "owner_id", Type: "uuid", NotNull: true},
			{Name: "note_id", Type: "uuid"},
			{Name: "source_id", Type: "uuid"},
			{Name: "role", Type: "text", NotNull: true}, // learner or qono
			{Name: "text", Type: "text", NotNull: true},
			// sources is a JSON array of {id, title} for the notes an answer
			// drew on.
			{Name: "sources", Type: "jsonb"},
			{Name: "model", Type: "text"},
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
			// note_id is the note the deck was made from, if any.
			{Name: "note_id", Type: "uuid"},
			// subject_id is the subject the deck is filed under: its note's,
			// when it was made from one.
			{Name: "subject_id", Type: "uuid"},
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
		// limit. Only the server writes it, with the API key: a learner who
		// could insert rows could fill another learner's slots. Learners
		// can read their own rows, and can neither change nor delete them,
		// so deleting a deck does not hand its generation back.
		Name: GenerationsTable,
		Columns: []interlude.Column{
			{Name: "owner_id", Type: "uuid", NotNull: true},
			{Name: "kind", Type: "text", NotNull: true},
			// slot is which of the day's allowed requests this row took:
			// owner, kind, UTC day and a number from 1 up to the limit (see
			// ClaimGeneration). Being unique, no two requests can take the
			// same one, so however many arrive at once, no more than the
			// limit get through. Null on rows from before slots.
			{Name: "slot", Type: "text", Unique: true},
			// file_id is the document itself, as the learner uploaded it.
			{Name: "file_id", Type: "text"},
			// cover_file_id is the cover it came with, as a JPEG the server
			// stored; null when it has none, and the app draws one.
			{Name: "cover_file_id", Type: "text"}, // see Generate* in store.go
		},
		Access: interlude.AccessRules{
			OwnerColumn: "owner_id",
			Select:      interlude.AccessOwner,
			Insert:      interlude.AccessNone,
			Update:      interlude.AccessNone,
			Delete:      interlude.AccessNone,
		},
	},
	{
		// sources are a subject's textbooks: documents the learner imported
		// (PDFs, slides), kept to read in the app, and read by the AI when it
		// answers questions and writes study guides. Their words live in
		// source_passages. The learner deletes one through the backend, which
		// deletes its passages, file and cover too.
		Name: SourcesTable,
		Columns: []interlude.Column{
			{Name: "owner_id", Type: "uuid", NotNull: true},
			{Name: "subject_id", Type: "uuid", NotNull: true},
			{Name: "title", Type: "text", NotNull: true},
			{Name: "file_name", Type: "text", NotNull: true, Default: ""},
			// kind is pdf or slides.
			{Name: "kind", Type: "text", NotNull: true},
			// file_id is the document itself, as the learner uploaded it.
			{Name: "file_id", Type: "text"},
			// cover_file_id is the cover it came with, as a JPEG the server
			// stored; null when it has none, and the app draws one.
			{Name: "cover_file_id", Type: "text"},
			// sections is how many pages or slides had words in them.
			{Name: "sections", Type: "integer", NotNull: true, Default: 0},
			// ready is false while the passages are being written, so a
			// half-imported source is never read.
			{Name: "ready", Type: "boolean", NotNull: true, Default: false},
		},
		Access: interlude.AccessRules{
			OwnerColumn: "owner_id",
			Select:      interlude.AccessOwner,
			Insert:      interlude.AccessOwner,
			Update:      interlude.AccessOwner,
			Delete:      interlude.AccessNone,
		},
	},
	{
		// source_passages are a source's words, a page or a few at a time:
		// the pieces the AI picks from by keyword, so a question reads the
		// right part of a long document rather than all of it.
		Name: PassagesTable,
		Columns: []interlude.Column{
			{Name: "owner_id", Type: "uuid", NotNull: true},
			{Name: "source_id", Type: "uuid", NotNull: true},
			{Name: "subject_id", Type: "uuid", NotNull: true},
			{Name: "position", Type: "integer", NotNull: true},
			// place is the passage's place in the document, such as
			// "Pages 3–4" or a slide's title.
			{Name: "place", Type: "text", NotNull: true, Default: ""},
			{Name: "text", Type: "text", NotNull: true},
		},
		Access: interlude.AccessRules{
			OwnerColumn: "owner_id",
			Select:      interlude.AccessOwner,
			Insert:      interlude.AccessOwner,
			Update:      interlude.AccessNone,
			Delete:      interlude.AccessNone,
		},
	},
	{
		// ink_reads tracks, per handwritten note, when its ink last changed
		// and when Qono last read it, so the server can read notes the
		// learner has stopped writing in (see ink.go). Only the server, with
		// the API key, touches it.
		Name: InkReadsTable,
		Columns: []interlude.Column{
			{Name: "owner_id", Type: "uuid", NotNull: true},
			{Name: "note_id", Type: "uuid", NotNull: true, Unique: true},
			{Name: "changed_at", Type: "timestamptz"},
			{Name: "read_at", Type: "timestamptz"},
			// due is whether the ink changed after the last read.
			{Name: "due", Type: "boolean", NotNull: true, Default: false},
		},
		Access: interlude.AccessRules{
			OwnerColumn: "owner_id",
			Select:      interlude.AccessNone,
			Insert:      interlude.AccessNone,
			Update:      interlude.AccessNone,
			Delete:      interlude.AccessNone,
		},
	},
}

// PhotoTypes are the image types a learner may upload as notes: the types
// vision models read.
var PhotoTypes = []string{"image/jpeg", "image/png", "image/webp", "image/gif"}

// AudioTypes are the recording types a learner may upload as lectures.
var AudioTypes = []string{"audio/mp4", "audio/m4a", "audio/x-m4a", "audio/aac", "audio/mpeg", "audio/wav", "audio/webm"}

// DocumentTypes are the files a learner may import as notes: PDFs and
// PowerPoint decks. See package document.
var DocumentTypes = document.Types

// MaxPhotoBytes is the largest page photo, which is also the largest image
// most vision models accept.
const MaxPhotoBytes = 5 << 20

// MaxAudioBytes is the largest lecture recording: what hosted Whisper
// servers accept in one request. The app records at a bitrate that fits
// about 90 minutes in it.
const MaxAudioBytes = 25 << 20

// MaxDocumentBytes is the largest PDF or PowerPoint deck a learner imports.
const MaxDocumentBytes = document.MaxBytes
