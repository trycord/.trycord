import { useSyncExternalStore } from 'react';

import type { Store } from './store';

// The bridge between the plain store and React. useSyncExternalStore is the
// supported way to read external state in React 19 - no tearing, no effect
// that re-renders one frame late.
export function useStore<T>(store: Store<T>): T {
  return useSyncExternalStore(store.subscribe, store.get, store.get);
}
