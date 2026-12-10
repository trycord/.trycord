// The rebuild's state primitive.
//
// Deliberately small: a value, a set of listeners and a way to change it.
// React reads it through useStore (useSyncExternalStore), so the store is not
// tied to React and can be tested on its own.

export interface Store<T> {
  get(): T;
  set(next: T): void;
  update(change: (previous: T) => T): void;
  subscribe(listener: () => void): () => void;
}

export function createStore<T>(initial: T): Store<T> {
  let value = initial;
  const listeners = new Set<() => void>();

  const set = (next: T): void => {
    value = next;
    for (const listener of [...listeners]) {
      try { listener(); } catch { /* one listener must not break the others */ }
    }
  };

  return {
    get: () => value,
    set,
    update: (change) => set(change(value)),
    subscribe(listener) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
  };
}
