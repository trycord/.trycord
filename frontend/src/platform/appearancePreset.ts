import { browserStorage, type KeyValueStorage } from './storage';

export const APPEARANCE_PRESETS = [
  { id: 'ember', name: 'Ember', description: 'Trycord’s original palette and shape, with your choice of colour mode.' },
  { id: 'frost', name: 'Frost', description: 'Midnight blue surfaces, icy accents and a cold flame beneath the glass.' },
  { id: 'slate', name: 'Slate', description: 'Cool charcoal, sharp corners and compact spacing.' },
  { id: 'paper', name: 'Paper', description: 'Warm white, soft corners and generous spacing.' },
] as const;
export type AppearancePreset = (typeof APPEARANCE_PRESETS)[number]['id'];

const KEY = 'trycord.appearance.preset';

// Christmas Eve through January 9, inclusive, on the Europe/Bucharest
// calendar (both boundaries fall in EET). This is one release, not an
// annually recurring theme change.
export const WINTER_FROST_START = Date.parse('2026-12-24T00:00:00+02:00');
export const WINTER_FROST_END = Date.parse('2027-01-10T00:00:00+02:00');

export function winterFrostActive(now = Date.now()): boolean {
  return now >= WINTER_FROST_START && now < WINTER_FROST_END;
}

export function storedAppearancePreset(storage: KeyValueStorage = browserStorage(), now = Date.now()): AppearancePreset {
  try {
    const value = storage.getItem(KEY);
    if (value === 'ember' || value === 'frost' || value === 'slate' || value === 'paper') return value;
  } catch { /* storage disabled: use the current default */ }
  return winterFrostActive(now) ? 'frost' : 'ember';
}

export function renderAppearancePreset(preset: AppearancePreset, root = document.documentElement) {
  root.dataset.appearancePreset = preset;
}

export function applyAppearancePreset(preset: AppearancePreset, root = document.documentElement, storage: KeyValueStorage = browserStorage()) {
  renderAppearancePreset(preset, root);
  try { storage.setItem(KEY, preset); } catch { /* session only */ }
}
