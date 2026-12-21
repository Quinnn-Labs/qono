// The saved copies, on phones and tablets: a key-value table in SQLite,
// which holds large values (whole transcripts) where the keychain can't.
//
// Required lazily: a build made before expo-sqlite was added has no native
// module, and importing it there would crash the app. There, copies live in
// memory for the session instead.

type KV = {
  getItem(k: string): Promise<string | null>;
  getItemSync?(k: string): string | null;
  setItem(k: string, v: string): Promise<void>;
  removeItem(k: string): Promise<void>;
  getAllKeys(): Promise<string[]>;
};

function open(): KV {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('expo-sqlite/kv-store').default as KV;
  } catch {
    const mem = new Map<string, string>();
    return {
      getItem: async (k) => mem.get(k) ?? null,
      setItem: async (k, v) => void mem.set(k, v),
      removeItem: async (k) => void mem.delete(k),
      getAllKeys: async () => [...mem.keys()],
    };
  }
}

const kv = open();

// Copies read or written this session, kept in memory: a screen shows its
// copy the moment it opens. A copy not in memory yet is read from SQLite at
// once, without waiting behind the queries that fill the app's first
// seconds.
const mem = new Map<string, string | null>();

function read(k: string): string | null {
  if (mem.has(k)) return mem.get(k) ?? null;
  if (!kv.getItemSync) throw new Error('no sync read');
  const v = kv.getItemSync(k);
  mem.set(k, v);
  return v;
}

export const store = {
  get: async (k: string) => {
    try {
      return read(k);
    } catch {
      const v = await kv.getItem(k);
      mem.set(k, v);
      return v;
    }
  },
  set: (k: string, v: string) => {
    mem.set(k, v);
    return kv.setItem(k, v);
  },
  remove: (k: string) => {
    mem.set(k, null);
    return kv.removeItem(k);
  },
  keys: () => kv.getAllKeys(),
};
