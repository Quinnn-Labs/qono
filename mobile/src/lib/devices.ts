// Where the learner is signed in: one row per install of the app in the
// devices table, so Settings can list them ("iPhone 12 Pro", "iPad Air").
//
// Each install keeps a random id of its own. It checks in when it opens
// signed in, which makes or refreshes its row, and removes the row when it
// signs out. The id stays when signing out, so signing back in reuses it.

import { Platform } from 'react-native';
import * as Device from 'expo-device';
import { getRandomValues } from 'expo-crypto';
import type { Row } from 'interlude-sdk';

import { device } from './device';
import { interlude } from './interlude';

const TABLE = 'devices';
const INSTALL_KEY = 'qono.install-id';
/** A row seen more often than this is not rewritten on every open. */
const QUIET_MS = 10 * 60_000;

export type DeviceKind = 'phone' | 'tablet' | 'desktop' | 'web';

export type SignedInDevice = {
  id: string;
  name: string;
  kind: DeviceKind;
  os: string;
  lastSeen: string | null;
  /** The device this is running on. */
  current: boolean;
};

let installId: Promise<string> | null = null;

/** This install's own id, made the first time it is asked for. */
function getInstallId(): Promise<string> {
  installId ??= (async () => {
    const saved = await device.get(INSTALL_KEY).catch(() => null);
    if (saved) return saved;
    const bytes = new Uint8Array(16);
    getRandomValues(bytes);
    const made = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    await device.set(INSTALL_KEY, made);
    return made;
  })();
  return installId;
}

/** What this device is, as the list shows it. */
function describe(): { name: string; kind: DeviceKind; os: string } {
  const os = [Device.osName, Device.osVersion].filter(Boolean).join(' ');
  if (Platform.OS === 'web') return { name: os ? `Browser on ${Device.osName}` : 'Web browser', kind: 'web', os };
  const kind: DeviceKind =
    Device.deviceType === Device.DeviceType.TABLET ? 'tablet' : Device.deviceType === Device.DeviceType.DESKTOP ? 'desktop' : 'phone';
  const fallback = kind === 'tablet' ? 'Tablet' : kind === 'desktop' ? 'Computer' : 'Phone';
  return { name: Device.modelName || fallback, kind, os };
}

async function ownRow(): Promise<Row | undefined> {
  const id = await getInstallId();
  const [row] = await interlude.table(TABLE).list({ limit: 1, filters: [{ column: 'install_id', op: 'eq', value: id }] });
  return row;
}

/** Records that this device is signed in and in use. Never throws. */
export async function checkIn(): Promise<void> {
  try {
    const me = interlude.auth.user;
    if (!me) return;
    const about = describe();
    const row = await ownRow();
    const now = new Date();
    if (!row) {
      await interlude.table(TABLE).insert({ owner_id: me.id, install_id: await getInstallId(), ...about, last_seen_at: now.toISOString() });
      return;
    }
    const seen = typeof row.last_seen_at === 'string' ? Date.parse(row.last_seen_at) : 0;
    const changed = row.name !== about.name || row.os !== about.os || row.kind !== about.kind;
    if (changed || now.getTime() - seen > QUIET_MS) {
      await interlude.table(TABLE).update(String(row.id), { ...about, last_seen_at: now.toISOString() });
    }
  } catch {
    // The list is a nicety: never let it get in the way of opening the app.
  }
}

/** Removes this device from the list, for signing out. Never throws. */
export async function checkOut(): Promise<void> {
  try {
    const row = await ownRow();
    if (row) await interlude.table(TABLE).delete(String(row.id));
  } catch {
    // Offline: the row stays until it is removed from another device.
  }
}

/** Every device the learner is signed in on, most recently used first, this one at the top. */
export async function listDevices(): Promise<SignedInDevice[]> {
  const [rows, mine] = await Promise.all([
    interlude.table(TABLE).list({ limit: 100, orderBy: 'last_seen_at', order: 'DESC' }),
    getInstallId(),
  ]);
  const list = rows.map(
    (r): SignedInDevice => ({
      id: String(r.id),
      name: String(r.name || 'Device'),
      kind: (['phone', 'tablet', 'desktop', 'web'].includes(String(r.kind)) ? r.kind : 'phone') as DeviceKind,
      os: String(r.os ?? ''),
      lastSeen: typeof r.last_seen_at === 'string' ? r.last_seen_at : null,
      current: r.install_id === mine,
    }),
  );
  return [...list.filter((d) => d.current), ...list.filter((d) => !d.current)];
}

/** Takes a device off the list. */
export function forgetDevice(id: string): Promise<void> {
  return interlude.table(TABLE).delete(id);
}
