// Reading the learner's study data straight from Interlude. Each table's
// access rules return only the signed-in learner's rows, so nothing here
// filters by owner. Writes that need the server (making decks, scheduling
// reviews, deleting) go through the backend in ../api.

import type { Row } from 'interlude-sdk';

import { interlude } from './interlude';
import { isNetworkError, readTable } from './offline';

export type Deck = {
  id: string;
  title: string;
  subject: string;
  summary: string;
  sourceKind: 'text' | 'photo';
  sourceFileId: string | null;
  cardCount: number;
  questionCount: number;
  generator: string;
  /** The subject the deck is filed under, if any. */
  subjectId: string | null;
  noteId: string | null;
  createdAt: string;
};

export type Card = {
  id: string;
  deckId: string;
  position: number;
  front: string;
  back: string;
  dueAt: string;
  intervalDays: number;
  reps: number;
};

export type Question = {
  id: string;
  prompt: string;
  choices: string[];
  answerIndex: number;
  explanation: string;
};

const str = (v: unknown) => (typeof v === 'string' ? v : '');
const num = (v: unknown) => (typeof v === 'number' ? v : Number(v ?? 0));

const toDeck = (r: Row): Deck => ({
  id: str(r.id),
  title: str(r.title),
  subject: str(r.subject),
  summary: str(r.summary),
  sourceKind: r.source_kind === 'photo' ? 'photo' : 'text',
  sourceFileId: typeof r.source_file_id === 'string' ? r.source_file_id : null,
  cardCount: num(r.card_count),
  questionCount: num(r.question_count),
  generator: str(r.generator),
  subjectId: typeof r.subject_id === 'string' && r.subject_id ? r.subject_id : null,
  noteId: typeof r.note_id === 'string' && r.note_id ? r.note_id : null,
  createdAt: str(r.created_at),
});

const toCard = (r: Row): Card => ({
  id: str(r.id),
  deckId: str(r.deck_id),
  position: num(r.position),
  front: str(r.front),
  back: str(r.back),
  dueAt: str(r.due_at),
  intervalDays: num(r.interval_days),
  reps: num(r.reps),
});

const toQuestion = (r: Row): Question => ({
  id: str(r.id),
  prompt: str(r.prompt),
  choices: Array.isArray(r.choices) ? r.choices.map(String) : [],
  answerIndex: num(r.answer_index),
  explanation: str(r.explanation),
});

/** The learner's finished decks, newest first. */
export async function listDecks(): Promise<Deck[]> {
  const rows = await readTable('decks').list({
    filters: [{ column: 'status', op: 'eq', value: 'ready' }],
    orderBy: 'created_at',
    order: 'DESC',
    limit: 200,
  });
  return rows.map(toDeck);
}

export async function getDeck(id: string): Promise<Deck> {
  return toDeck(await readTable('decks').get(id));
}

export async function renameDeck(id: string, title: string): Promise<Deck> {
  return toDeck(await interlude.table('decks').update(id, { title }));
}

/** Every one of the learner's cards, for search. */
export async function allCards(): Promise<Card[]> {
  const rows = await readTable('cards').list({ orderBy: 'created_at', order: 'DESC', limit: 1000 });
  return rows.map(toCard);
}

/** A deck's cards in order. */
export async function deckCards(deckId: string): Promise<Card[]> {
  try {
    const rows = await readTable('cards').list({
      filters: [{ column: 'deck_id', op: 'eq', value: deckId }],
      orderBy: 'position',
      order: 'ASC',
      limit: 100,
    });
    return rows.map(toCard);
  } catch (err) {
    // Offline and never opened here: the saved copy of every card has them.
    if (!isNetworkError(err)) throw err;
    const all = await allCards().catch(() => null);
    if (!all) throw err;
    return all.filter((c) => c.deckId === deckId).sort((a, b) => a.position - b.position);
  }
}

/** Cards due now, most overdue first: across every deck, or in one. */
export async function dueCards(deckId?: string): Promise<Card[]> {
  const rows = await readTable('cards').list({
    filters: [
      { column: 'due_at', op: 'lte', value: new Date().toISOString() },
      ...(deckId ? [{ column: 'deck_id', op: 'eq' as const, value: deckId }] : []),
    ],
    orderBy: 'due_at',
    order: 'ASC',
    limit: 200,
  }, `due:${deckId ?? 'all'}`);
  return rows.map(toCard);
}

/** How many cards are due now in each deck, by deck ID. */
export async function dueByDeck(): Promise<Map<string, number>> {
  const { groups } = await readTable('cards').summarize({
    measure: 'count',
    groupBy: 'deck_id',
    filters: [{ column: 'due_at', op: 'lte', value: new Date().toISOString() }],
  }, 'due-by-deck');
  return new Map(groups.map((g) => [String(g.key), Number(g.value ?? 0)]));
}

export async function deckQuestions(deckId: string): Promise<Question[]> {
  const rows = await readTable('questions').list({
    filters: [{ column: 'deck_id', op: 'eq', value: deckId }],
    orderBy: 'position',
    order: 'ASC',
  });
  return rows.map(toQuestion);
}

export type Progress = {
  /** Days in a row, ending today or yesterday, with at least one review. */
  streak: number;
  reviewedToday: number;
  /** The last seven days, oldest first, ending today. */
  week: { day: Date; count: number }[];
};

/** Streak and today's count, from the review log of the last 60 days. */
export async function progress(now = new Date()): Promise<Progress> {
  const since = new Date(now);
  since.setDate(since.getDate() - 60);
  const rows = await readTable('reviews').list({
    filters: [{ column: 'created_at', op: 'gte', value: since.toISOString() }],
    orderBy: 'created_at',
    order: 'DESC',
    limit: 1000,
  }, 'last-60-days');
  const days = new Set(rows.map((r) => localDay(new Date(str(r.created_at)))));
  const today = localDay(now);
  const reviewedToday = rows.filter((r) => localDay(new Date(str(r.created_at))) === today).length;

  const perDay = new Map<string, number>();
  for (const r of rows) {
    const k = localDay(new Date(str(r.created_at)));
    perDay.set(k, (perDay.get(k) ?? 0) + 1);
  }
  const week = Array.from({ length: 7 }, (_, i) => {
    const day = new Date(now);
    day.setDate(day.getDate() - (6 - i));
    return { day, count: perDay.get(localDay(day)) ?? 0 };
  });

  let streak = 0;
  const cursor = new Date(now);
  if (!days.has(today)) cursor.setDate(cursor.getDate() - 1); // today isn't over yet
  while (days.has(localDay(cursor))) {
    streak++;
    cursor.setDate(cursor.getDate() - 1);
  }
  return { streak, reviewedToday, week };
}

function localDay(d: Date): string {
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

/** A plain name for what wrote a deck. */
export function generatorLabel(generator: string): string {
  return generator === 'offline' ? 'Made offline' : `Made with ${generator}`;
}
