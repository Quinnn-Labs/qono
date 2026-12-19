// Subjects: the learner's courses or topics, each a notebook on the desk.
// Notes and decks name one through subject_id. Read and written straight to
// Interlude through the SDK; the subjects table's access rules return only
// the signed-in learner's rows.

import type { Row } from 'interlude-sdk';

import { api } from '../api';
import { subjectColors } from '../ui/theme';
import { interlude } from './interlude';
import { readTable } from './offline';
import { forgetPdf } from './pdfFiles';
import { deleteQuizzes } from './quizzes';
import { listSources } from './sources';

export type Subject = { id: string; name: string; color: string; position: number };

const str = (v: unknown) => (typeof v === 'string' ? v : '');

const toSubject = (r: Row): Subject => ({
  id: str(r.id),
  name: str(r.name),
  color: /^#[0-9a-f]{6}$/i.test(str(r.color)) ? str(r.color) : subjectColors[0]!,
  position: typeof r.position === 'number' ? r.position : 0,
});

/** The learner's subjects, in desk order. */
export async function listSubjects(): Promise<Subject[]> {
  const rows = await readTable('subjects').list({ orderBy: 'position', order: 'ASC', limit: 200 });
  return rows.map(toSubject);
}

export async function getSubject(id: string): Promise<Subject> {
  return toSubject(await readTable('subjects').get(id));
}

/** Makes a subject at the end of the desk. */
export async function createSubject(name: string, color: string, position: number): Promise<Subject> {
  const me = interlude.auth.user;
  if (!me) throw new Error('Sign in first.');
  return toSubject(await interlude.table('subjects').insert({ owner_id: me.id, name: name.trim(), color, position }));
}

export async function updateSubject(id: string, fields: { name?: string; color?: string }): Promise<Subject> {
  return toSubject(await interlude.table('subjects').update(id, { ...fields, ...(fields.name ? { name: fields.name.trim() } : {}) }));
}

/**
 * Deletes a subject. Its notes and decks stay, unfiled; its documents (its
 * knowledge base) are deleted. All that happens first, so a failure partway
 * leaves the subject in place rather than rows pointing at a subject that is
 * gone.
 */
export async function deleteSubject(id: string): Promise<void> {
  const resources = await listSources(id).catch(() => []);
  await api.study.ClearSubjectSources(id);
  resources.forEach((r) => forgetPdf(r.id));
  for (const table of ['notes', 'decks'] as const) {
    const rows = await readTable(table).list({ filters: [{ column: 'subject_id', op: 'eq', value: id }], limit: 1000 });
    for (const r of rows) await interlude.table(table).update(str(r.id), { subject_id: null });
  }
  await deleteQuizzes(id);
  await interlude.table('subjects').delete(id);
}

/** A colour no subject uses yet, else the next in turn. */
export function nextColor(subjects: Subject[]): string {
  const used = new Set(subjects.map((s) => s.color.toLowerCase()));
  return subjectColors.find((c) => !used.has(c.toLowerCase())) ?? subjectColors[subjects.length % subjectColors.length]!;
}
