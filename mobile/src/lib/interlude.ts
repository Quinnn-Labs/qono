import { Platform } from 'react-native';
import { createClient } from 'interlude-sdk';

import { INTERLUDE_PROJECT_ID, INTERLUDE_PUBLISHABLE_KEY, INTERLUDE_URL } from './config';
import { device } from './device';

/**
 * The app's one Interlude client. It holds the learner's session and reads
 * their decks and cards directly; each table's access rules let it see only
 * the signed-in learner's own rows.
 */
export const interlude = createClient({
  projectId: INTERLUDE_PROJECT_ID,
  publishableKey: INTERLUDE_PUBLISHABLE_KEY,
  baseUrl: INTERLUDE_URL,
  // Sessions live in the device's keychain/keystore. On the web the SDK
  // uses localStorage itself.
  storage: Platform.OS === 'web' ? undefined : device,
});
