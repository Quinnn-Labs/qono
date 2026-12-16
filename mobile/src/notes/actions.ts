import { Alert } from 'react-native';
import { router } from 'expo-router';
import * as Haptics from 'expo-haptics';

import { api } from '../api';
import { inkedPages, pageToPNG } from '../lib/ink';
import { message } from '../lib/errors';
import { binNote, createNote, listPages, Note, NoteKind, updateNote } from '../lib/notes';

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

/**
 * A note's quick menu, from a long press or its ⋯ button in a list: pin or
 * unpin it, or move it to the bin (restorable for 30 days, so no second
 * question). onChanged reloads the list.
 */
export function noteMenu(note: Note, onChanged?: () => void) {
  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
  const title = note.title || 'Untitled';
  const run = (work: Promise<unknown>, failed: string) =>
    work.then(
      () => onChanged?.(),
      (err) => Alert.alert(failed, message(err)),
    );
  Alert.alert(title, 'Moving a note to the bin keeps it there for 30 days.', [
    {
      text: note.pinned ? 'Unpin' : 'Pin to the top',
      onPress: () => run(updateNote(note.id, { pinned: !note.pinned }), note.pinned ? 'Couldn’t unpin it' : 'Couldn’t pin it'),
    },
    {
      text: 'Move to bin',
      style: 'destructive',
      onPress: () => {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        run(binNote(note.id), 'Couldn’t move it to the bin');
      },
    },
    { text: 'Cancel', style: 'cancel' },
  ]);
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
