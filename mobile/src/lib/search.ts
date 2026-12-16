// Search across everything the learner has: notes (typed words, handwriting
// read by the AI, lecture transcripts), decks, and flashcards. It loads the
// learner's rows once and matches on the device, so results update as they
// type with no round trip.

import { allCards, Card, Deck, listDecks } from './data';
import { listNotes, Note } from './notes';
import { listSubjects, Subject } from './subjects';

export type Library = { notes: Note[]; decks: Deck[]; cards: Card[]; subjects: Subject[] };

export async function loadLibrary(): Promise<Library> {
  const [notes, decks, cards, subjects] = await Promise.all([listNotes(), listDecks(), allCards(), listSubjects()]);
  return { notes, decks, cards, subjects };
}

/** A piece of text around the first match, for showing a hit in context. */
export type Snippet = { before: string; match: string; after: string };

export type Hits = {
  notes: { note: Note; snippet: Snippet | null }[];
  decks: Deck[];
  cards: { card: Card; deck: Deck | undefined }[];
  subjects: Subject[];
};

const MAX_EACH = 30;

/** Everything that matches every word of the query, best first. */
export function search(lib: Library, query: string): Hits {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const empty: Hits = { notes: [], decks: [], cards: [], subjects: [] };
  if (words.length === 0) return empty;
  const all = (text: string) => {
    const t = text.toLowerCase();
    return words.every((w) => t.includes(w));
  };

  const notes = lib.notes
    .map((note) => {
      // text holds every kind's words: typed, read from handwriting, or
      // transcribed from a lecture.
      const body = note.text;
      const inTitle = all(note.title);
      if (!inTitle && !all(`${note.title} ${body}`)) return null;
      return { note, snippet: snippetOf(body, words), score: inTitle ? 2 : 1 };
    })
    .filter((h): h is NonNullable<typeof h> => h !== null)
    .sort((a, b) => b.score - a.score)
    .slice(0, MAX_EACH)
    .map(({ note, snippet }) => ({ note, snippet }));

  const deckById = new Map(lib.decks.map((d) => [d.id, d]));
  return {
    notes,
    decks: lib.decks.filter((d) => all(`${d.title} ${d.subject} ${d.summary}`)).slice(0, MAX_EACH),
    cards: lib.cards
      .filter((c) => deckById.has(c.deckId) && all(`${c.front} ${c.back}`))
      .slice(0, MAX_EACH)
      .map((card) => ({ card, deck: deckById.get(card.deckId) })),
    subjects: lib.subjects.filter((s) => all(s.name)),
  };
}

/** About 40 characters either side of the first word's first match. */
export function snippetOf(text: string, words: string[]): Snippet | null {
  const flat = text.replace(/^#+\s|^>\s|^- \[[ x]\]\s|^[-*]\s/gm, '').replace(/\s+/g, ' ');
  const lower = flat.toLowerCase();
  for (const w of words) {
    const i = lower.indexOf(w);
    if (i < 0) continue;
    const start = Math.max(0, i - 40);
    const end = Math.min(flat.length, i + w.length + 60);
    return {
      before: (start > 0 ? '…' : '') + flat.slice(start, i),
      match: flat.slice(i, i + w.length),
      after: flat.slice(i + w.length, end) + (end < flat.length ? '…' : ''),
    };
  }
  return null;
}

export function hitCount(h: Hits): number {
  return h.notes.length + h.decks.length + h.cards.length + h.subjects.length;
}
