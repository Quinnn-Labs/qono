import { interlude } from './interlude';
import { store } from './offline/store';

export type SavedSummary = { text: string; sourceIds: string[]; updatedAt: string };

const prefixFor = (userId: string) => `qono.summary:${userId}:`;
const keyFor = (subjectId: string) => `${prefixFor(interlude.auth.user?.id ?? 'anon')}${subjectId}`;

export async function getSavedSummary(subjectId: string): Promise<SavedSummary | null> {
  const raw = await store.get(keyFor(subjectId));
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<SavedSummary>;
    return typeof value.text === 'string' && Array.isArray(value.sourceIds)
      ? { text: value.text, sourceIds: value.sourceIds.filter((id): id is string => typeof id === 'string'), updatedAt: value.updatedAt ?? '' }
      : null;
  } catch {
    return null;
  }
}

export async function saveSummary(subjectId: string, summary: SavedSummary): Promise<void> {
  await store.set(keyFor(subjectId), JSON.stringify(summary));
}

export async function removeSavedSummary(subjectId: string): Promise<void> {
  await store.remove(keyFor(subjectId));
}

/** Forgets every summary a learner saved on this device, for deleting their account. */
export async function clearSummaries(userId: string): Promise<void> {
  const keys = await store.keys();
  await Promise.all(keys.filter((k) => k.startsWith(prefixFor(userId))).map((k) => store.remove(k)));
}
