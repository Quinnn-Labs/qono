import { router } from 'expo-router';

import { api } from '../api';
import { inkedPages, pageToPNG } from '../lib/ink';
import { createNote, listPages, NoteKind } from '../lib/notes';

/**
 * Starts a note and opens it: a typed or handwritten note is made at once;
 * a lecture opens the recorder, which makes the note when it saves. With a
 * subject, the note is filed under it.
 */
export async function startNote(kind: NoteKind, subjectId?: string | null): Promise<void> {
  if (kind === 'lecture') {
    router.push({ pathname: '/record', params: subjectId ? { subject: subjectId } : {} });
    return;
  }
  const note = await createNote(kind, subjectId ? { subject_id: subjectId } : {});
  router.push({ pathname: '/note/[id]', params: { id: note.id } });
}

/** Opens the importer for a PDF or slides, filing the note under a subject. */
export function importDocument(subjectId?: string | null) {
  router.push({ pathname: '/import', params: subjectId ? { subject: subjectId } : {} });
}

/** Reads a handwritten note's pages into text now, and returns the text. */
export async function readHandwriting(noteId: string): Promise<string> {
  const pages = inkedPages(await listPages(noteId));
  if (pages.length === 0) throw new Error('There’s no writing on this note yet.');
  const images = pages
    .slice(0, 12)
    .map((p) => pageToPNG(p))
    .filter((d): d is string => !!d)
    .map((data) => ({ data, media_type: 'image/png' }));
  if (images.length === 0) throw new Error('This device can’t render the pages for reading.');
  const res = await api.study.ReadHandwriting(noteId, { pages: images });
  return res.text;
}
