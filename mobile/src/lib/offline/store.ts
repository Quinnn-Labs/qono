// The saved copies, on the web: localStorage. (Phones use store.native.ts.)
const ls = () => (typeof localStorage === 'undefined' ? null : localStorage);

export const store = {
  get: async (k: string) => ls()?.getItem(k) ?? null,
  set: async (k: string, v: string) => {
    try {
      ls()?.setItem(k, v);
    } catch {
      // Full: the copy is a nicety, so the read still succeeds without it.
    }
  },
  remove: async (k: string) => ls()?.removeItem(k),
  keys: async () => {
    const s = ls();
    return s ? Array.from({ length: s.length }, (_, i) => s.key(i)!).filter(Boolean) : [];
  },
};
