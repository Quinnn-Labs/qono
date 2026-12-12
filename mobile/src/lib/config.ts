// Settings come from mobile/.env.local (see README.md). Expo inlines
// EXPO_PUBLIC_ variables at build time; none of them is a secret.

function required(name: string, value: string | undefined): string {
  if (!value) throw new Error(`Set ${name} in mobile/.env.local`);
  return value;
}

/** The Qono backend. On an Android emulator use http://10.0.2.2:4000; on a
 * phone, your computer's LAN address. */
export const API_URL = process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:4000';

export const INTERLUDE_PROJECT_ID = required('EXPO_PUBLIC_INTERLUDE_PROJECT_ID', process.env.EXPO_PUBLIC_INTERLUDE_PROJECT_ID);

/** The project's publishable key (il_pk_...). Safe to ship: it names the
 * project and authorises nothing on its own. */
export const INTERLUDE_PUBLISHABLE_KEY = required(
  'EXPO_PUBLIC_INTERLUDE_PUBLISHABLE_KEY',
  process.env.EXPO_PUBLIC_INTERLUDE_PUBLISHABLE_KEY,
);

/** Empty for Interlude itself; set only for a local Interlude. */
export const INTERLUDE_URL = process.env.EXPO_PUBLIC_INTERLUDE_URL || undefined;

/** Where the app's source code lives, linked from Settings. Optional. */
export const SOURCE_URL = process.env.EXPO_PUBLIC_SOURCE_URL || undefined;
