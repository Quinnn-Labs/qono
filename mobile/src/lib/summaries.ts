import { interlude } from './interlude';
import { store } from './offline/store';

export type SavedSummary = { text: string; sourceIds: string[]; updatedAt: string };

const keyFor = (subjectId: string) => `qono.summary:${interlude.auth.user?.id ?? 'anon'}:${subjectId}`;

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
