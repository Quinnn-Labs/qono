// Reading offline. Every read of the learner's data saves what came back on
// the device; when the network is down, or too slow, the saved copy is used
// instead, and the app says it is offline. Only a network failure falls back:
// a real answer from the server (not found, not allowed) still counts.
//
// Copies are kept per user and cleared when they sign out.

import { useSyncExternalStore } from 'react';
import { InterludeError } from 'interlude-sdk';
import type { ListOptions, Row, SummarizeOptions } from 'interlude-sdk';

import { isAPIError } from '../../api';
import { interlude } from '../interlude';
import { store } from './store';

const PREFIX = 'qono.copy:';
/** How long to wait for the server before showing the saved copy. */
const PATIENCE_MS = 8000;
/**
 * With a saved copy to show, how long to wait for the server before showing
 * it. The server's answer still lands, and screens reload if it differs.
 */
const QUICK_MS = 800;

// ---- Whether the app is offline, for the banner ----

let offline = false;
const listeners = new Set<(off: boolean) => void>();
const reconnects = new Set<() => void>();

function setOffline(next: boolean) {
  if (next === offline) return;
  offline = next;
  listeners.forEach((l) => l(next));
  if (!next) reconnects.forEach((l) => l());
}

// The device says when the network comes and goes, so the banner shows at
// once and screens refresh as soon as it is back. Required lazily: a build
// made before NetInfo was added has no native module, and importing it there
// would crash the app. Without it, failed requests still tell us.
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const NetInfo: typeof import('@react-native-community/netinfo').default = require('@react-native-community/netinfo').default;
  NetInfo.addEventListener((state) => {
    if (state.isConnected === false || state.isInternetReachable === false) setOffline(true);
    else if (state.isInternetReachable === true) setOffline(false);
  });
} catch {
  // No NetInfo in this build.
}

/** Calls back each time the app gets its connection back. */
export function onReconnect(cb: () => void): () => void {
  reconnects.add(cb);
  return () => {
    reconnects.delete(cb);
  };
}

/** True while the last attempt to reach the server failed for want of a network. */
export function useOffline(): boolean {
  return useSyncExternalStore(subscribe, () => offline);
}

function subscribe(cb: () => void): () => void {
  const l = () => cb();
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

/** A failure to reach the server at all, as opposed to an answer from it. */
export function isNetworkError(err: unknown): boolean {
  if (err instanceof InterludeError) return err.code === 'network_error' || err.status === 0;
  if (isAPIError(err)) return err.status === 0 || err.message.startsWith('TypeError');
  return err instanceof TypeError;
}

/** Reports how a request to the server went, for anything not read through here. */
export function noteReach(err?: unknown) {
  if (err === undefined) setOffline(false);
  else if (isNetworkError(err)) setOffline(true);
}

// ---- Read-through ----

const keyFor = (key: string) => `${PREFIX}${interlude.auth.user?.id ?? 'anon'}:${key}`;

// ---- Showing the copy at once ----

let instant = false;

/**
 * Runs a screen's load with its reads answered from the saved copy at once,
 * where there is one; each read still goes to the server, and onFresher
 * reports what changed. For screens that only show data and reload on
 * onFresher: an editor must start from the server's version. Only reads
 * made before load first awaits are covered; later ones wait as usual.
 */
export function showingCopies<T>(load: () => Promise<T>): Promise<T> {
  instant = true;
  try {
    return load();
  } finally {
    instant = false;
  }
}

// ---- Newer than what was shown ----

const fresher = new Set<() => void>();
let fresherTimer: ReturnType<typeof setTimeout> | undefined;

/**
 * Calls back when the server answers a read that was shown from the saved
 * copy, with something different: the screen should load again.
 */
export function onFresher(cb: () => void): () => void {
  fresher.add(cb);
  return () => {
    fresher.delete(cb);
  };
}

// A screen makes several reads at once; one reload covers them all.
function announceFresher() {
  clearTimeout(fresherTimer);
  fresherTimer = setTimeout(() => fresher.forEach((l) => l()), 50);
}

/**
 * Fetches, saving the result. When the server is slow and there is a saved
 * copy, returns the copy after a moment instead, and announces the server's
 * answer when it comes if it differs. Offline, returns the copy. With no
 * copy, waits for the server, and its error stands.
 */
export async function through<T>(key: string, fetch: () => Promise<T>): Promise<T> {
  // Read now: the flag is only set while the screen's load starts.
  const patience = instant ? 0 : QUICK_MS;
  const fresh = fetch().then(
    async (value) => {
      setOffline(false);
      // Saved before it is returned, so a reload it causes reads it.
      await store.set(keyFor(key), JSON.stringify(value)).catch(() => {});
      return value;
    },
    (err) => {
      if (isNetworkError(err)) setOffline(true);
      else if (err instanceof InterludeError && err.status === 404) store.remove(keyFor(key)).catch(() => {});
      throw err;
    },
  );
  // The saved copy, read from the device while the request is out.
  const copy = store.get(keyFor(key)).catch(() => null);
  // A slow network shows the copy: soon when there is one, else after a
  // while, in case it is the network that is down.
  let timer: ReturnType<typeof setTimeout> | undefined;
  const slow = copy.then(
    (raw) =>
      new Promise<'slow'>((resolve) => {
        timer = setTimeout(() => resolve('slow'), raw === null ? PATIENCE_MS : patience);
      }),
  );
  try {
    const first = await Promise.race([fresh, slow]);
    if (first !== 'slow') return first;
    const raw = await copy;
    if (raw === null) return await fresh;
    fresh.then(
      (value) => {
        if (JSON.stringify(value) !== raw) announceFresher();
      },
      () => {},
    );
    return JSON.parse(raw) as T;
  } catch (err) {
    if (!isNetworkError(err)) throw err;
    const raw = await copy;
    if (raw === null) throw err;
    return JSON.parse(raw) as T;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Reads from one of the learner's tables, through the saved copy. Reads whose
 * options change every call (a filter on "now") pass a steady `key`.
 */
export function readTable(name: string) {
  const t = interlude.table(name);
  return {
    list: (options?: ListOptions, key?: string): Promise<Row[]> => through(`${name}.list:${key ?? JSON.stringify(options ?? {})}`, () => t.list(options)),
    page: (options?: ListOptions, key?: string) => through(`${name}.page:${key ?? JSON.stringify(options ?? {})}`, () => t.page(options)),
    get: (id: string): Promise<Row> => through(`${name}.get:${id}`, () => t.get(id)),
    summarize: (options?: SummarizeOptions, key?: string) =>
      through(`${name}.summarize:${key ?? JSON.stringify(options ?? {})}`, () => t.summarize(options)),
  };
}

/** Forgets every saved copy on this device, for signing out. */
export async function clearCopies(): Promise<void> {
  const keys = await store.keys().catch(() => [] as string[]);
  await Promise.all(keys.filter((k) => k.startsWith(PREFIX)).map((k) => store.remove(k).catch(() => {})));
}
