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

class NoCopy extends Error {}

async function saved<T>(key: string): Promise<T> {
  const raw = await store.get(keyFor(key)).catch(() => null);
  if (raw === null) throw new NoCopy();
  return JSON.parse(raw) as T;
}

/**
 * Fetches, saving the result; offline or too slow, returns the saved copy
 * instead. With no copy, the network's error stands.
 */
export async function through<T>(key: string, fetch: () => Promise<T>): Promise<T> {
  const fresh = fetch().then(
    (value) => {
      setOffline(false);
      store.set(keyFor(key), JSON.stringify(value)).catch(() => {});
      return value;
    },
    (err) => {
      if (isNetworkError(err)) setOffline(true);
      else if (err instanceof InterludeError && err.status === 404) store.remove(keyFor(key)).catch(() => {});
      throw err;
    },
  );
  // A slow network shows the copy after a while; the fetch still lands in the
  // copy for next time.
  let timer: ReturnType<typeof setTimeout> | undefined;
  const slow = new Promise<'slow'>((resolve) => {
    timer = setTimeout(() => resolve('slow'), PATIENCE_MS);
  });
  try {
    const first = await Promise.race([fresh, slow]).finally(() => clearTimeout(timer));
    if (first !== 'slow') return first;
    try {
      const copy = await saved<T>(key);
      fresh.catch(() => {});
      return copy;
    } catch {
      return await fresh;
    }
  } catch (err) {
    if (!isNetworkError(err)) throw err;
    try {
      return await saved<T>(key);
    } catch {
      throw err;
    }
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
