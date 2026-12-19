// The learner's preferences row: settings that follow them from device to
// device, such as the daily goal and their face. One row per learner; the
// database refuses a second, so two devices saving at once both end up
// updating the same row.

import type { Row } from 'interlude-sdk';

import { interlude } from './interlude';
import { readTable } from './offline';

const TABLE = 'preferences';

/** The learner's preferences, or null before anything was saved. */
export async function getPrefs(): Promise<Row | null> {
  const [row] = await readTable(TABLE).list({ limit: 1 });
  return row ?? null;
}

/** Saves some preferences: updates the learner's row, or makes it the first time. */
export async function savePrefs(patch: Row): Promise<void> {
  const me = interlude.auth.user;
  if (!me) throw new Error('Sign in first.');
  const row = await getPrefs();
  if (row) {
    await interlude.table(TABLE).update(String(row.id), patch);
    return;
  }
  try {
    await interlude.table(TABLE).insert({ owner_id: me.id, ...patch });
  } catch (err) {
    // Another device made the row a moment ago: update that one.
    const made = await getPrefs();
    if (!made) throw err;
    await interlude.table(TABLE).update(String(made.id), patch);
  }
}
