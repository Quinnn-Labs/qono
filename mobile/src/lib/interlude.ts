import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { createClient, type StorageAdapter } from 'interlude-sdk';

import { INTERLUDE_PROJECT_ID, INTERLUDE_PUBLISHABLE_KEY, INTERLUDE_URL } from './config';

// Sessions live in the device's keychain/keystore. On the web, where
// SecureStore does not exist, the SDK falls back to localStorage itself.
const secureStorage: StorageAdapter = {
  get: (key) => SecureStore.getItemAsync(key),
  set: (key, value) => SecureStore.setItemAsync(key, value),
  remove: (key) => SecureStore.deleteItemAsync(key),
};

/**
 * The app's one Interlude client. It holds the learner's session and reads
 * their decks and cards directly; each table's access rules let it see only
 * the signed-in learner's own rows.
 */
export const interlude = createClient({
  projectId: INTERLUDE_PROJECT_ID,
  publishableKey: INTERLUDE_PUBLISHABLE_KEY,
  baseUrl: INTERLUDE_URL,
  storage: Platform.OS === 'web' ? undefined : secureStorage,
});
