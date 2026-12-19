// PDFs kept on the device, so a resource's pages open offline. The first
// time a PDF is opened online it shows from its link while a copy downloads
// into the app's documents folder in the background; after that it opens
// from there, with or without a connection.
// Deleting the resource, or signing out, removes the file.

import { Platform } from 'react-native';
import { Directory, File, Paths } from 'expo-file-system';

import { fileUrl, Source } from './sources';

const folder = () => new Directory(Paths.document, 'resources');
const fileFor = (id: string) => new File(folder(), `${id}.pdf`);

const saving = new Set<string>();

/** Downloads a copy in the background, once at a time per resource. */
function save(id: string, url: string): void {
  if (saving.has(id)) return;
  saving.add(id);
  (async () => {
    const dir = folder();
    if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
    await File.downloadFileAsync(url, fileFor(id), { idempotent: true });
  })()
    .catch(() => {
      // No space, or the connection dropped: try again next time it opens.
    })
    .finally(() => saving.delete(id));
}

/**
 * Where to read a PDF resource from: the copy on this device if there is
 * one; else its link, saving a copy for next time. Null offline when it was
 * never saved, or when the resource has no file. On the web, the link.
 */
export async function localPdf(source: Source): Promise<string | null> {
  if (source.kind !== 'pdf') return null;
  if (Platform.OS === 'web') return fileUrl(source);
  const file = fileFor(source.id);
  if (file.exists) return file.uri;
  let url: string | null;
  try {
    url = await fileUrl(source);
  } catch {
    return null; // offline, and not saved yet
  }
  if (url) save(source.id, url);
  return url;
}

/** Removes a resource's saved PDF, once the resource is deleted. */
export function forgetPdf(id: string): void {
  if (Platform.OS === 'web') return;
  try {
    const file = fileFor(id);
    if (file.exists) file.delete();
  } catch {
    // Already gone.
  }
}

/** Removes every saved PDF, for signing out. */
export function clearPdfs(): void {
  if (Platform.OS === 'web') return;
  try {
    const dir = folder();
    if (dir.exists) dir.delete();
  } catch {
    // Nothing saved.
  }
}
