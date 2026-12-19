// The saved copies, on phones and tablets: a key-value table in SQLite,
// which holds large values (whole transcripts) where the keychain can't.
//
// Required lazily: a build made before expo-sqlite was added has no native
// module, and importing it there would crash the app. There, copies live in
// memory for the session instead.

type KV = {
  getItem(k: string): Promise<string | null>;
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

export const store = {
  get: (k: string) => kv.getItem(k),
  set: (k: string, v: string) => kv.setItem(k, v),
  remove: (k: string) => kv.removeItem(k),
  keys: () => kv.getAllKeys(),
};
