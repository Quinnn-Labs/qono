// Avatars are DiceBear "adventurer" faces, as Interlude's console draws them
// (Interlude ADR-0022): one friendly look, never a photo.
//
// The face the learner picks is saved in their preferences row, so it is the
// same on every device they use. The Interlude SDK can't set an end user's
// avatarUrl, so it lives there rather than on the user. A copy is kept on the
// device too, so the face shows at once and offline. Without a pick, everyone
// gets a default face seeded from a hash of their user id: the same on every
// device, and the image host never learns the id.

import { useEffect, useState } from 'react';
import { getRandomValues } from 'expo-crypto';
import type { EndUser } from 'interlude-sdk';

import { device } from './device';
import { getPrefs, savePrefs } from './prefs';

const PREFIX = 'https://api.dicebear.com/7.x/adventurer/png?seed=';
const SUFFIX = '&size=128';
/** This device's copy: "<user id> <seed>", or "<user id> " for the default. */
const CACHE_KEY = 'qono.avatar';
/** Where earlier versions kept a pick on the device only; moved up once. */
const LEGACY_KEY = 'qono.avatar-seed';
const SEED = /^[A-Za-z0-9_-]{1,64}$/;

/** The avatar for a seed. Seeds are URL-safe by construction, so no encoding. */
export function avatarUrl(seed: string): string {
  return PREFIX + seed + SUFFIX;
}

/** A fresh random seed: ten base-36 characters. */
export function randomSeed(): string {
  const bytes = new Uint8Array(10);
  getRandomValues(bytes);
  return Array.from(bytes, (b) => (b % 36).toString(36)).join('');
}

/** The default seed for a user: FNV-1a of the id, so the id itself never leaves. */
export function defaultSeed(userId: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < userId.length; i++) {
    hash ^= userId.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return `d${(hash >>> 0).toString(36)}`;
}

function valid(seed: unknown): string | null {
  return typeof seed === 'string' && SEED.test(seed) ? seed : null;
}

/** The pick for a user, as far as this device knows: a seed, or null for the default. */
type Known = { user: string; seed: string | null };

let known: Known | null = null;
const listeners = new Set<(k: Known | null) => void>();
const syncing = new Map<string, Promise<void>>();

function tell(next: Known | null) {
  known = next;
  listeners.forEach((l) => l(next));
}

async function remember(user: string, seed: string | null) {
  tell({ user, seed });
  await device.set(CACHE_KEY, `${user} ${seed ?? ''}`).catch(() => {});
}

/** Shows this device's copy at once, then brings it in line with the account. */
function sync(user: string): Promise<void> {
  const running = syncing.get(user);
  if (running) return running;
  const run = (async () => {
    const cached = await device.get(CACHE_KEY).catch(() => null);
    if (cached && known?.user !== user) {
      const space = cached.indexOf(' ');
      if (space > 0 && cached.slice(0, space) === user) tell({ user, seed: valid(cached.slice(space + 1)) });
    }
    try {
      let seed = valid((await getPrefs())?.avatar_seed);
      // A face picked before faces followed the learner: keep it, unless the
      // account already has one.
      const legacy = valid(await device.get(LEGACY_KEY).catch(() => null));
      if (legacy && !seed) {
        await savePrefs({ avatar_seed: legacy });
        seed = legacy;
      }
      if (legacy) await device.remove(LEGACY_KEY).catch(() => {});
      await remember(user, seed);
    } catch {
      // Offline or the server is away: the device's copy stands for now.
    }
  })().finally(() => syncing.delete(user));
  syncing.set(user, run);
  return run;
}

/** Saves the learner's face to their account; null goes back to the default. */
export async function setAvatarSeed(user: string, seed: string | null): Promise<void> {
  if (seed !== null && !SEED.test(seed)) throw new Error('Not an avatar seed.');
  await savePrefs({ avatar_seed: seed });
  await remember(user, seed);
}

/** Forgets this device's copy, for signing out. The account keeps the face. */
export async function clearAvatar(): Promise<void> {
  tell(null);
  await device.remove(CACHE_KEY).catch(() => {});
  await device.remove(LEGACY_KEY).catch(() => {});
}

/** The signed-in user's avatar: the face they picked, else the default. */
export function useAvatar(user: EndUser | null): { url: string | null; seed: string | null } {
  const [now, setNow] = useState<Known | null>(known);
  const id = user?.id;
  useEffect(() => {
    listeners.add(setNow);
    if (id) sync(id);
    return () => {
      listeners.delete(setNow);
    };
  }, [id]);
  if (!user) return { url: null, seed: null };
  const picked = now?.user === user.id ? now.seed : null;
  const s = picked ?? defaultSeed(user.id);
  return { url: avatarUrl(s), seed: s };
}
