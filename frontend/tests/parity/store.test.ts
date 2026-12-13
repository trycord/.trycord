import { describe, expect, it } from 'vitest';

import { createStore } from '../../src/platform/store';

describe('the store', () => {
  it('holds a value and tells its listeners', () => {
    const store = createStore({ count: 0 });
    const seen: number[] = [];
    const stop = store.subscribe(() => seen.push(store.get().count));

    store.set({ count: 1 });
    store.update((previous) => ({ count: previous.count + 1 }));
    stop();
    store.set({ count: 10 });

    expect(store.get().count).toBe(10);
    expect(seen).toEqual([1, 2]);
  });

  it('one broken listener does not stop the others', () => {
    const store = createStore(0);
    const seen: number[] = [];
    store.subscribe(() => { throw new Error('broken'); });
    store.subscribe(() => seen.push(store.get()));

    expect(() => store.set(1)).not.toThrow();
    expect(seen).toEqual([1]);
  });
});
