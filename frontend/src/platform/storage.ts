// The one storage contract the rebuild reads its session and settings from.
//
// A browser can refuse storage (private modes, a blocked third-party frame),
// and a rebuild that threw on the first read would take the whole interface
// with it. Callers get localStorage when it works and a memory store when it
// does not - the session then lasts as long as the tab, which is honest.

export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

const memory = new Map<string, string>();

const fallback: KeyValueStorage = {
  getItem: (key) => memory.get(key) ?? null,
  setItem: (key, value) => { memory.set(key, value); },
  removeItem: (key) => { memory.delete(key); },
};

export function browserStorage(): KeyValueStorage {
  try {
    const storage = globalThis.localStorage;
    if (storage) return storage;
  } catch { /* storage is disabled; the memory store is the honest fallback */ }
  return fallback;
}
