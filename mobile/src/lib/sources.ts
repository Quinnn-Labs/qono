// Sources: a subject's textbooks. Each is a document the learner imported
// (a PDF or slides): kept to read in the app, shown on the subject's shelf
// with the cover it came with, and read by the AI when the learner asks
// questions or makes study guides in that subject. The backend writes them
// on import; the app reads them straight from Interlude and deletes them
// through the backend, which deletes their passages, file and cover too.

import type { Row } from 'interlude-sdk';

import { api } from '../api';
import { interlude } from './interlude';
import { readTable } from './offline';
import { forgetPdf } from './pdfFiles';

export type SourceKind = 'pdf' | 'slides';

export type Source = {
  id: string;
  subjectId: string;
  title: string;
  fileName: string;
  kind: SourceKind;
  /** Pages or slides with words on them. */
  sections: number;
  /** The document as uploaded, in the learner's storage. */
  fileId: string;
  hasCover: boolean;
  createdAt: string;
};

/** A piece of a textbook's text, as the AI reads it. */
export type Passage = { id: string; position: number; place: string; text: string };

const str = (v: unknown) => (typeof v === 'string' ? v : '');

const toSource = (r: Row): Source => ({
  id: str(r.id),
  subjectId: str(r.subject_id),
  title: str(r.title),
  fileName: str(r.file_name),
  kind: r.kind === 'slides' ? 'slides' : 'pdf',
  sections: typeof r.sections === 'number' ? r.sections : 0,
  fileId: str(r.file_id),
  hasCover: !!str(r.cover_file_id),
  createdAt: str(r.created_at),
});

export async function getSource(id: string): Promise<Source> {
  return toSource(await readTable('sources').get(id));
}

/** A textbook's text, in order: what its text view shows. */
export async function listPassages(sourceId: string): Promise<Passage[]> {
  const out: Passage[] = [];
  for (let offset = 0; ; offset += 1000) {
    const { rows, hasMore } = await readTable('source_passages').page({
      filters: [{ column: 'source_id', op: 'eq', value: sourceId }],
      orderBy: 'position',
      order: 'ASC',
      limit: 1000,
      offset,
    });
    for (const r of rows) {
      out.push({ id: str(r.id), position: typeof r.position === 'number' ? r.position : 0, place: str(r.place), text: str(r.text) });
    }
    if (!hasMore) return out;
  }
}

/** A short-lived link to the document itself, or null if it wasn't kept
 * (documents imported before textbooks). */
export async function fileUrl(s: Source): Promise<string | null> {
  if (!s.fileId) return null;
  return (await interlude.storage.get(s.fileId)).downloadUrl ?? null;
}

// Cover links are short-lived: keep each for a few minutes so the shelf
// doesn't ask again on every visit, then fetch a fresh one.
const COVER_TTL = 10 * 60 * 1000;
const covers = new Map<string, { at: number; url: Promise<string | null> }>();

/** A short-lived link to the cover the document came with, or null. */
export function coverUrl(s: Source): Promise<string | null> {
  if (!s.hasCover) return Promise.resolve(null);
  const hit = covers.get(s.id);
  if (hit && Date.now() - hit.at < COVER_TTL) return hit.url;
  const url = api.study.SourceCover(s.id).then(
    (res) => res.url || null,
    () => {
      covers.delete(s.id);
      return null;
    },
  );
  covers.set(s.id, { at: Date.now(), url });
  return url;
}

/** A subject's documents, newest first. Half-imported ones are left out. */
export async function listSources(subjectId: string): Promise<Source[]> {
  const rows = await readTable('sources').list({
    filters: [
      { column: 'subject_id', op: 'eq', value: subjectId },
      { column: 'ready', op: 'eq', value: true },
    ],
    orderBy: 'created_at',
    order: 'DESC',
    limit: 500,
  });
  return rows.map(toSource);
}

export async function deleteSource(id: string): Promise<void> {
  await api.study.DeleteSource(id);
  forgetPdf(id);
}

/** "12 pages" or "1 slide". */
export function sourceSize(s: Source): string {
  const unit = s.kind === 'slides' ? 'slide' : 'page';
  return `${s.sections} ${unit}${s.sections === 1 ? '' : 's'}`;
}
