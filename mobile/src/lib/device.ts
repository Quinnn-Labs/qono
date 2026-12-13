// Small values kept on this device: the keychain/keystore on phones and
// tablets (SecureStore), localStorage on the web.

import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

const web = Platform.OS === 'web';

export const device = {
  get: (k: string): Promise<string | null> => (web ? Promise.resolve(localStorage.getItem(k)) : SecureStore.getItemAsync(k)),
  set: (k: string, v: string): Promise<void> =>
    web ? Promise.resolve(localStorage.setItem(k, v)) : SecureStore.setItemAsync(k, v),
  remove: (k: string): Promise<void> => (web ? Promise.resolve(localStorage.removeItem(k)) : SecureStore.deleteItemAsync(k)),
};
