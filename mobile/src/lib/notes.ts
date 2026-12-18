// Notes, read and written straight to Interlude through the SDK. Each
// table's access rules return only the signed-in learner's rows. The AI work
// on notes (reading handwriting, study guides, questions, decks) goes through
// the backend in ../api.

import type { Row } from 'interlude-sdk';

import { interlude } from './interlude';

export type NoteKind = 'typed' | 'handwritten' | 'lecture';

/** A typed note is a list of blocks. */
export type BlockType = 'p' | 'h' | 'check' | 'bullet' | 'number' | 'quote' | 'code';
export type Block = { id: string; type: BlockType; text: string; done?: boolean };

export type Note = {
  id: string;
  kind: NoteKind;
  title: string;
  blocks: Block[];
  text: string;
  textBy: string;
  guide: string | null;
  guideBy: string | null;
  audioFileId: string | null;
  durationSeconds: number | null;
  pinned: boolean;
  /** The subject the note is filed under, if any. */
  subjectId: string | null;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

const str = (v: unknown) => (typeof v === 'string' ? v : '');
const strOrNull = (v: unknown) => (typeof v === 'string' && v ? v : null);

const toNote = (r: Row): Note => ({
  id: str(r.id),
  kind: (['typed', 'handwritten', 'lecture'].includes(str(r.kind)) ? r.kind : 'typed') as NoteKind,
  title: str(r.title),
  blocks: Array.isArray(r.blocks) ? (r.blocks as Block[]) : [],
  text: str(r.text),
  textBy: str(r.text_by),
  guide: strOrNull(r.guide),
  guideBy: strOrNull(r.guide_by),
  audioFileId: strOrNull(r.audio_file_id),
  durationSeconds: typeof r.duration_seconds === 'number' ? r.duration_seconds : null,
  pinned: r.pinned === true,
  subjectId: strOrNull(r.subject_id),
  deletedAt: strOrNull(r.deleted_at),
  createdAt: str(r.created_at),
  updatedAt: str(r.updated_at),
});

export function newBlock(type: BlockType = 'p', text = ''): Block {
  return { id: Math.random().toString(36).slice(2, 10), type, text, ...(type === 'check' ? { done: false } : {}) };
}

/** A typed note's words as plain text, which is what the AI reads. */
export function blocksToText(blocks: Block[]): string {
  let n = 0;
  return blocks
    .map((b) => {
      n = b.type === 'number' ? n + 1 : 0;
      switch (b.type) {
        case 'h':
          return `## ${b.text}`;
        case 'check':
          return `- [${b.done ? 'x' : ' '}] ${b.text}`;
        case 'bullet':
          return `- ${b.text}`;
        case 'number':
          return `${n}. ${b.text}`;
        case 'quote':
          return `> ${b.text}`;
        case 'code':
          return '```\n' + b.text + '\n```';
        default:
          return b.text;
      }
    })
    .filter((s) => s.trim() !== '')
    .join('\n');
}

/** The learner's notes, pinned first then newest. */
export async function listNotes(opts: { bin?: boolean } = {}): Promise<Note[]> {
  const rows = await interlude.table('notes').list({
    filters: [{ column: 'deleted_at', op: 'is', value: opts.bin ? 'not_null' : 'null' }],
    orderBy: opts.bin ? 'deleted_at' : 'updated_at',
    order: 'DESC',
    limit: 500,
  });
  const notes = rows.map(toNote);
  return opts.bin ? notes : [...notes.filter((n) => n.pinned), ...notes.filter((n) => !n.pinned)];
}

/** The most recently changed notes, newest first: a few rows, for the desk. */
export async function recentNotes(limit: number): Promise<Note[]> {
  const rows = await interlude.table('notes').list({
    filters: [{ column: 'deleted_at', op: 'is', value: 'null' }],
    orderBy: 'updated_at',
    order: 'DESC',
    limit,
  });
  return rows.map(toNote);
}

/** How many notes (not in the bin) each subject holds, counted by the server. */
export async function notesPerSubject(): Promise<Map<string, number>> {
  const { groups } = await interlude.table('notes').summarize({
    measure: 'count',
    groupBy: 'subject_id',
    filters: [{ column: 'deleted_at', op: 'is', value: 'null' }],
  });
  return new Map(groups.filter((g) => g.key != null).map((g) => [String(g.key), Number(g.value ?? 0)]));
}

/** Files a note under a subject, or under none. */
export function fileNote(id: string, subjectId: string | null) {
  return updateNote(id, { subject_id: subjectId });
}

export async function getNote(id: string): Promise<Note> {
  return toNote(await interlude.table('notes').get(id));
}

/** Makes a note. Interlude stores no empty-string column default, so every
 * text column is sent. */
export async function createNote(kind: NoteKind, fields: Partial<Record<string, unknown>> = {}): Promise<Note> {
  const me = interlude.auth.user;
  if (!me) throw new Error('Sign in first.');
  const row = await interlude.table('notes').insert({
    owner_id: me.id,
    kind,
    title: '',
    text: '',
    text_by: kind === 'typed' ? 'learner' : '',
    ...(kind === 'typed' ? { blocks: [newBlock('p')] } : {}),
    ...fields,
  });
  return toNote(row);
}

/** Saves a typed note's title and blocks, with their plain text. */
export async function saveTyped(id: string, title: string, blocks: Block[]): Promise<void> {
  await interlude.table('notes').update(id, { title, blocks, text: blocksToText(blocks), text_by: 'learner' });
}

export async function updateNote(id: string, fields: Record<string, unknown>): Promise<Note> {
  return toNote(await interlude.table('notes').update(id, fields));
}

/** Moves a note to the bin. It can be restored until it is deleted for good. */
export function binNote(id: string) {
  return updateNote(id, { deleted_at: new Date().toISOString() });
}

export function restoreNote(id: string) {
  return updateNote(id, { deleted_at: null });
}

// ---- Ink ----

/** A point: x, y in page units, and pen pressure 0–1. */
export type Point = [number, number, number];

export type Tool = 'pen' | 'highlighter';

export type Stroke = { tool: Tool; color: string; width: number; points: Point[] };

export type Paper = 'blank' | 'lined' | 'grid' | 'dots';

export type Page = { id: string; position: number; strokes: Stroke[]; width: number; height: number; paper: Paper };

/** Every page is this size in page units, A4-ish; it scales to the screen. */
export const PAGE_WIDTH = 1000;
export const PAGE_HEIGHT = 1414;

const toPage = (r: Row): Page => ({
  id: str(r.id),
  position: typeof r.position === 'number' ? r.position : 0,
  strokes: Array.isArray(r.strokes) ? (r.strokes as Stroke[]) : [],
  width: typeof r.width === 'number' ? r.width : PAGE_WIDTH,
  height: typeof r.height === 'number' ? r.height : PAGE_HEIGHT,
  paper: (['blank', 'lined', 'grid', 'dots'].includes(str(r.paper)) ? r.paper : 'lined') as Paper,
});

export async function listPages(noteId: string): Promise<Page[]> {
  const rows = await interlude.table('note_pages').list({
    filters: [{ column: 'note_id', op: 'eq', value: noteId }],
    orderBy: 'position',
    order: 'ASC',
  });
  return rows.map(toPage);
}

export async function addPage(noteId: string, position: number, paper: Paper): Promise<Page> {
  const me = interlude.auth.user!;
  return toPage(
    await interlude.table('note_pages').insert({
      owner_id: me.id,
      note_id: noteId,
      position,
      strokes: [],
      width: PAGE_WIDTH,
      height: PAGE_HEIGHT,
      paper,
    }),
  );
}

export async function savePage(page: Page): Promise<void> {
  await interlude.table('note_pages').update(page.id, { strokes: page.strokes, paper: page.paper });
}

export async function deletePage(id: string): Promise<void> {
  await interlude.table('note_pages').delete(id);
}

// ---- Chat ----

/** A note, or a document in a subject's knowledge base, that an answer cites.
 * Answers from before documents have no kind: they are notes. */
export type MessageSource = { id: string; title: string; kind?: string; subject_id?: string };

export type Message = {
  id: string;
  role: 'learner' | 'qono';
  text: string;
  sources: MessageSource[];
  createdAt: string;
};

/** The chat about one note, one resource (sourceId), or across everything (both null). */
export async function listMessages(noteId: string | null, sourceId: string | null = null): Promise<Message[]> {
  const rows = await interlude.table('messages').list({
    filters: noteId
      ? [{ column: 'note_id', op: 'eq', value: noteId }]
      : sourceId
        ? [{ column: 'source_id', op: 'eq', value: sourceId }]
        : [
            { column: 'note_id', op: 'is', value: 'null' },
            { column: 'source_id', op: 'is', value: 'null' },
          ],
    orderBy: 'created_at',
    order: 'ASC',
    limit: 200,
  });
  return rows.map((r) => ({
    id: str(r.id),
    role: r.role === 'qono' ? 'qono' : 'learner',
    text: str(r.text),
    sources: Array.isArray(r.sources) ? (r.sources as Message['sources']) : [],
    createdAt: str(r.created_at),
  }));
}

/** A short line from a note for the list: its first words. */
export function preview(n: Note): string {
  const text = n.kind === 'typed' ? blocksToText(n.blocks) : n.text;
  return text
    .replace(/^#+\s|^- \[[ x]\]\s|^[-*>]\s|^\d+\.\s|```/gm, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 160);
}

export function noteDate(iso: string): string {
  const d = new Date(iso);
  const day = d.getDate();
  const suffix = day % 10 === 1 && day !== 11 ? 'st' : day % 10 === 2 && day !== 12 ? 'nd' : day % 10 === 3 && day !== 13 ? 'rd' : 'th';
  return `${d.toLocaleDateString(undefined, { weekday: 'long' })}, ${day}${suffix} of ${d.toLocaleDateString(undefined, { month: 'long' })}`;
}
