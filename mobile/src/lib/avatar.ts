// Avatars are DiceBear "adventurer" faces, as Interlude's console draws them
// (Interlude ADR-0022): one friendly look, never a photo.
//
// The Interlude SDK can't save an avatar for a project's end users, so a
// chosen face is kept on this device. Without one, everyone gets a default
// face seeded from a hash of their user id: the same on every device, and the
// image host never learns the id.

import { useEffect, useState } from 'react';
import { getRandomValues } from 'expo-crypto';
import type { EndUser } from 'interlude-sdk';

import { device } from './device';

const PREFIX = 'https://api.dicebear.com/7.x/adventurer/png?seed=';
const SUFFIX = '&size=128';
const STORE_KEY = 'qono.avatar-seed';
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

let chosen: string | null | undefined;
const listeners = new Set<(seed: string | null) => void>();

async function loadSeed(): Promise<string | null> {
  if (chosen !== undefined) return chosen;
  const raw = await device.get(STORE_KEY).catch(() => null);
  chosen = raw && SEED.test(raw) ? raw : null;
  return chosen;
}

/** Keeps the chosen face on this device; null goes back to the default. */
export async function setAvatarSeed(seed: string | null): Promise<void> {
  if (seed !== null && !SEED.test(seed)) throw new Error('Not an avatar seed.');
  chosen = seed;
  await (seed ? device.set(STORE_KEY, seed) : device.remove(STORE_KEY));
  listeners.forEach((l) => l(seed));
}

/** Forgets the chosen face, for signing out. */
export function clearAvatar(): Promise<void> {
  return setAvatarSeed(null);
}

/** The signed-in user's avatar: the face chosen here, else the default. */
export function useAvatar(user: EndUser | null): { url: string | null; seed: string | null } {
  const [seed, setSeed] = useState<string | null | undefined>(chosen);
  useEffect(() => {
    loadSeed().then(setSeed);
    listeners.add(setSeed);
    return () => {
      listeners.delete(setSeed);
    };
  }, []);
  if (!user) return { url: null, seed: null };
  const s = seed ?? defaultSeed(user.id);
  return { url: avatarUrl(s), seed: s };
}
