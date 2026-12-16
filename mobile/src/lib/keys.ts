// Bring your own key: a learner's AI keys, kept on this device only.
//
// Keys are saved in the device's keychain (SecureStore; localStorage on the
// web, which is weaker, and said so in Settings). Each request to the Qono
// backend carries the chosen keys in the X-Qono-AI header; the backend uses
// them for that request and never stores them.

import { device as store } from './device';

export type Provider = 'openai' | 'groq' | 'gemini' | 'claude';

export const providers: {
  id: Provider;
  name: string;
  keyHint: string;
  where: string;
  /** The provider's page for making a key. */
  url: string;
  /** What the provider is good for here, in a few words. */
  blurb: string;
  speech: boolean;
}[] = [
  { id: 'openai', name: 'OpenAI', keyHint: 'sk-…', where: 'platform.openai.com → API keys', url: 'https://platform.openai.com/api-keys', blurb: 'Notes, answers and lectures', speech: true },
  { id: 'groq', name: 'Groq', keyHint: 'gsk_…', where: 'console.groq.com → API Keys', url: 'https://console.groq.com/keys', blurb: 'Free tier · very fast · lectures too', speech: true },
  { id: 'gemini', name: 'Gemini', keyHint: 'AIza…', where: 'aistudio.google.com → Get API key', url: 'https://aistudio.google.com/apikey', blurb: 'Free tier · notes, answers and lectures', speech: true },
  { id: 'claude', name: 'Claude', keyHint: 'sk-ant-…', where: 'console.anthropic.com → API keys', url: 'https://console.anthropic.com/settings/keys', blurb: 'Notes and answers · no lectures', speech: false },
];

export type SavedKey = { provider: Provider; key: string; textModel: string; speechModel: string };

/** Which saved key does each job. */
export type KeyChoice = { text: Provider | null; speech: Provider | null };

export type KeySettings = { keys: Partial<Record<Provider, SavedKey>>; use: KeyChoice };

const STORE_KEY = 'qono.ai-keys';
const empty: KeySettings = { keys: {}, use: { text: null, speech: null } };

let cache: KeySettings | null = null;
const listeners = new Set<(s: KeySettings) => void>();

export async function loadKeys(): Promise<KeySettings> {
  if (cache) return cache;
  try {
    const raw = await store.get(STORE_KEY);
    cache = raw ? { ...empty, ...JSON.parse(raw) } : empty;
  } catch {
    cache = empty;
  }
  return cache!;
}

async function save(next: KeySettings) {
  cache = next;
  await store.set(STORE_KEY, JSON.stringify(next));
  listeners.forEach((l) => l(next));
}

/** Saves a checked key. It becomes the text key if there is none, and the
 * speech key if there is none and the provider can transcribe. */
export async function saveKey(k: SavedKey) {
  const s = await loadKeys();
  const use = { ...s.use };
  if (!use.text && k.textModel) use.text = k.provider;
  if (!use.speech && k.speechModel) use.speech = k.provider;
  await save({ keys: { ...s.keys, [k.provider]: k }, use });
}

export async function removeKey(p: Provider) {
  const s = await loadKeys();
  const keys = { ...s.keys };
  delete keys[p];
  const others = Object.values(keys) as SavedKey[];
  const use: KeyChoice = {
    text: s.use.text === p ? (others.find((k) => k.textModel)?.provider ?? null) : s.use.text,
    speech: s.use.speech === p ? (others.find((k) => k.speechModel)?.provider ?? null) : s.use.speech,
  };
  await save({ keys, use });
}

export async function setUse(use: KeyChoice) {
  const s = await loadKeys();
  await save({ ...s, use });
}

/** Forgets every key, for signing out. */
export async function clearKeys() {
  cache = empty;
  await store.remove(STORE_KEY);
  listeners.forEach((l) => l(empty));
}

export function onKeysChange(l: (s: KeySettings) => void): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

/** The X-Qono-AI header for the chosen keys, or undefined for none. */
export async function keysHeader(): Promise<string | undefined> {
  const { keys, use } = await loadKeys();
  const text = use.text ? keys[use.text] : undefined;
  const speech = use.speech ? keys[use.speech] : undefined;
  const body: Record<string, { provider: string; key: string; model: string }> = {};
  if (text?.textModel) body.text = { provider: text.provider, key: text.key, model: text.textModel };
  if (speech?.speechModel) body.speech = { provider: speech.provider, key: speech.key, model: speech.speechModel };
  if (!body.text && !body.speech) return undefined;
  return base64(JSON.stringify(body));
}

function base64(s: string): string {
  // btoa needs Latin-1; keys and model IDs are ASCII, but stay safe.
  return btoa(unescape(encodeURIComponent(s)));
}
