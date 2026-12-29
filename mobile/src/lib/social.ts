// Signing in with Google and Apple, through Interlude.
//
// By default both run in the system's sign-in browser on Interlude's shared
// Google and Apple apps, and come back to the app at qono://auth: the app
// needs no client IDs (Interlude ADR-0052). The project lists "qono://"
// under Allowed sites, plus "exp://" to try it in Expo Go. On the web, the
// SDK sends the page to the provider and back.
//
// A fork with its own Google or Apple app can use the platform's native
// sign-in sheet instead: set the Google client IDs below, or
// EXPO_PUBLIC_APPLE_NATIVE=1 with the bundle ID listed in Interlude.

import { Platform } from 'react-native';
import * as AppleAuthentication from 'expo-apple-authentication';
import { getRandomValues } from 'expo-crypto';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import type { InAppSignInOptions } from 'interlude-sdk';

import { interlude } from './interlude';

// The SDK makes its PKCE verifier with crypto.getRandomValues, which React
// Native does not always provide.
const g = globalThis as { crypto?: { getRandomValues?: typeof getRandomValues } };
if (!g.crypto?.getRandomValues) g.crypto = { ...(g.crypto ?? {}), getRandomValues };

/** The in-app sign-in: the system's sign-in browser, back to qono://auth
 * (or exp://…/--/auth in Expo Go). */
function inApp(): InAppSignInOptions {
  return {
    redirectTo: Linking.createURL('auth'),
    openAuthSession: async (url, redirectTo) => {
      const res = await WebBrowser.openAuthSessionAsync(url, redirectTo);
      return res.type === 'success' ? res.url : null;
    },
  };
}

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
  return true; // in-app sign-in, or native when configured
}

export async function appleAvailable(): Promise<boolean> {
  if (Platform.OS === 'web') return process.env.EXPO_PUBLIC_APPLE_WEB === '1';
  return true; // in-app sign-in works on Android too
}

const APPLE_NATIVE = process.env.EXPO_PUBLIC_APPLE_NATIVE === '1';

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
  const native = nativeGoogle();
  if (!native) {
    if (!(await interlude.auth.signInWithGoogle(inApp()))) throw new Cancelled();
    return;
  }
  await native.GoogleSignin.hasPlayServices();
  const res = await native.GoogleSignin.signIn();
  if (res.type !== 'success') throw new Cancelled();
  const idToken = res.data.idToken;
  if (!idToken) throw new Error('Google didn’t send a sign-in token. Check the web client ID.');
  await interlude.auth.signInWithGoogleNative(idToken);
}

export async function signInWithApple(): Promise<void> {
  if (Platform.OS === 'web') {
    interlude.auth.signInWithApple({ redirectTo: window.location.href });
    return;
  }
  const native = APPLE_NATIVE && Platform.OS === 'ios' && (await AppleAuthentication.isAvailableAsync().catch(() => false));
  if (!native) {
    if (!(await interlude.auth.signInWithApple(inApp()))) throw new Cancelled();
    return;
  }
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
  await signOutProviders();
}

/** Signs out of the native Google module, where used. */
export async function signOutProviders(): Promise<void> {
  await nativeGoogle()?.GoogleSignin.signOut().catch(() => {});
}
