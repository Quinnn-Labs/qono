// Signing in with Google and Apple.
//
// On phones and tablets the platform's own sign-in sheet hands back an ID
// token, which the Interlude SDK exchanges for a session. On the web, the SDK
// sends the browser to Google and back. Both providers must be switched on
// for the project in Interlude's dashboard; see README.md.
//
// Google's native sign-in needs a development build (it is not in Expo Go)
// and the client IDs below. Where either is missing, the button is hidden.

import { Platform } from 'react-native';
import * as AppleAuthentication from 'expo-apple-authentication';

import { interlude } from './interlude';

const GOOGLE_WEB_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID || '';
const GOOGLE_IOS_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID || '';

type GoogleModule = typeof import('@react-native-google-signin/google-signin');

let google: GoogleModule | null | undefined;

/** The native Google module, or null in Expo Go or without client IDs. */
function nativeGoogle(): GoogleModule | null {
  if (google !== undefined) return google;
  google = null;
  if (Platform.OS === 'web' || !GOOGLE_WEB_CLIENT_ID || (Platform.OS === 'ios' && !GOOGLE_IOS_CLIENT_ID)) return google;
  try {
    // Required lazily: importing it where the native module is missing
    // (Expo Go) would crash the app at launch.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod: GoogleModule = require('@react-native-google-signin/google-signin');
    mod.GoogleSignin.configure({ webClientId: GOOGLE_WEB_CLIENT_ID, iosClientId: GOOGLE_IOS_CLIENT_ID || undefined });
    google = mod;
  } catch {
    google = null;
  }
  return google;
}

export async function googleAvailable(): Promise<boolean> {
  if (Platform.OS === 'web') return process.env.EXPO_PUBLIC_GOOGLE_WEB === '1';
  return nativeGoogle() !== null;
}

export async function appleAvailable(): Promise<boolean> {
  if (Platform.OS !== 'ios') return false;
  return AppleAuthentication.isAvailableAsync().catch(() => false);
}

/** Thrown when the learner closes the sign-in sheet; not an error to show. */
export class Cancelled extends Error {}

export async function signInWithGoogle(): Promise<void> {
  if (Platform.OS === 'web') {
    // Leaves the page and comes back to this one. The SDK we pin (0.10) does
    // not send the current page itself, so say it here; any page on an
    // allowed site works, and localhost always does. Redundant, and safe to
    // drop, once interlude-sdk is upgraded past the allowed-sites release.
    interlude.auth.signInWithGoogle({ redirectTo: window.location.href });
    return;
  }
  const g = nativeGoogle();
  if (!g) throw new Error('Google sign-in isn’t set up in this build.');
  await g.GoogleSignin.hasPlayServices();
  const res = await g.GoogleSignin.signIn();
  if (res.type !== 'success') throw new Cancelled();
  const idToken = res.data.idToken;
  if (!idToken) throw new Error('Google didn’t send a sign-in token. Check the web client ID.');
  await interlude.auth.signInWithGoogleNative(idToken);
}

export async function signInWithApple(): Promise<void> {
  let cred: AppleAuthentication.AppleAuthenticationCredential;
  try {
    cred = await AppleAuthentication.signInAsync({
      requestedScopes: [
        AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
        AppleAuthentication.AppleAuthenticationScope.EMAIL,
      ],
    });
  } catch (err) {
    if ((err as { code?: string }).code === 'ERR_REQUEST_CANCELED') throw new Cancelled();
    throw err;
  }
  if (!cred.identityToken) throw new Error('Apple didn’t send a sign-in token.');
  // Apple sends the name only on the first sign-in, so pass it on now.
  await interlude.auth.signInWithAppleNative(cred.identityToken, {
    givenName: cred.fullName?.givenName ?? undefined,
    familyName: cred.fullName?.familyName ?? undefined,
  });
}

/** Signs out of Interlude and, where used, Google. */
export async function signOutEverywhere(): Promise<void> {
  await interlude.auth.signOut();
  await nativeGoogle()?.GoogleSignin.signOut().catch(() => {});
}
