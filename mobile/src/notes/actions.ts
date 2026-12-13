import { api } from '../api';
import { inkedPages, pageToPNG } from '../lib/ink';
import { listPages } from '../lib/notes';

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
