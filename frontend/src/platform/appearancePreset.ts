import { browserStorage, type KeyValueStorage } from './storage';

export const APPEARANCE_PRESETS = [
  { id: 'ember', name: 'Ember', description: 'Trycord’s original palette and shape, with your choice of colour mode.' },
  { id: 'frost', name: 'Frost', description: 'Midnight blue surfaces, icy accents and a cold flame beneath the glass.' },
  { id: 'slate', name: 'Slate', description: 'Cool charcoal, sharp corners and compact spacing.' },
  { id: 'paper', name: 'Paper', description: 'Warm white, soft corners and generous spacing.' },
] as const;
export type AppearancePreset = (typeof APPEARANCE_PRESETS)[number]['id'];

const KEY = 'trycord.appearance.preset';

export function storedAppearancePreset(storage: KeyValueStorage = browserStorage()): AppearancePreset {
  try {
    const value = storage.getItem(KEY);
    if (value === 'frost' || value === 'slate' || value === 'paper') return value;
  } catch { /* use Ember */ }
  return 'ember';
}

export function applyAppearancePreset(preset: AppearancePreset, root = document.documentElement, storage: KeyValueStorage = browserStorage()) {
  root.dataset.appearancePreset = preset;
  try { storage.setItem(KEY, preset); } catch { /* session only */ }
}
