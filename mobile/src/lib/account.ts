// Deleting the learner's account, from Settings. Their data goes first,
// while they can still sign in to try again if it fails: the backend erases
// their rows and files. Then Interlude deletes the login, which signs them
// out everywhere, and what this device kept is cleared.

import { api } from '../api';
import { clearAvatar } from './avatar';
import { setReminder } from './goal';
import { interlude } from './interlude';
import { clearKeys } from './keys';
import { clearCopies } from './offline';
import { clearPdfs } from './pdfFiles';
import { signOutProviders } from './social';
import { clearSummaries } from './summaries';

/** Deletes the learner's account and everything in it, for good. Safe to call again if it fails. */
export async function deleteAccount(): Promise<void> {
  const me = interlude.auth.user;
  if (!me) throw new Error('Sign in first.');
  await api.study.DeleteAccount();
  await interlude.auth.deleteAccount();
  // The account is gone: a failure to tidy the device is not worth an error.
  clearPdfs();
  await Promise.allSettled([clearKeys(), clearAvatar(), clearCopies(), clearSummaries(me.id), setReminder(null), signOutProviders()]);
}
