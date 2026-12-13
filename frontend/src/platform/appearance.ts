// Interface density: how much air the same layout carries.
//
// The choice is one attribute on the root element; the stylesheet owns what
// each profile means, so a control cannot change its own label while the
// interface stays the same. Compact, comfortable and spacious are the three
// profiles, and the choice is remembered with the rest of the reader's
// preferences.

import { browserStorage, type KeyValueStorage } from './storage';

export type Density = 'compact' | 'comfortable' | 'spacious';

export const DENSITIES: readonly Density[] = ['compact', 'comfortable', 'spacious'];

const STORAGE_KEY = 'trycord.density';

export function isDensity(value: unknown): value is Density {
  return value === 'compact' || value === 'comfortable' || value === 'spacious';
}

export function storedDensity(storage: KeyValueStorage = browserStorage()): Density {
  try {
    const value = storage.getItem(STORAGE_KEY);
    if (isDensity(value)) return value;
  } catch { /* storage disabled: the default is the honest answer */ }
  return 'comfortable';
}

export function applyDensity(
  density: Density,
  root: HTMLElement = document.documentElement,
  storage: KeyValueStorage = browserStorage(),
): Density {
  root.dataset.density = density;
  try { storage.setItem(STORAGE_KEY, density); } catch { /* session only */ }
  return density;
}
