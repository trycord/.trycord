export const VISUAL_OPTIONS = {
  accent: ['neutral', 'ember', 'teal', 'violet'],
  font: ['trycord', 'system', 'mono'],
  text: ['normal', 'large', 'largest'],
  motion: ['system', 'reduced'],
  contrast: ['standard', 'high'],
  panels: ['solid', 'soft'],
  icons: ['standard', 'large'],
} as const;

export type VisualPreferences = { [K in keyof typeof VISUAL_OPTIONS]: (typeof VISUAL_OPTIONS)[K][number] };
export const DEFAULT_VISUAL: VisualPreferences = {
  accent: 'neutral', font: 'trycord', text: 'normal', motion: 'system',
  contrast: 'standard', panels: 'solid', icons: 'standard',
};
const STORAGE_KEY = 'trycord.appearance.visual.v2';
const LEGACY_KEY = 'trycord.appearance.visual.v1';

function choice<K extends keyof VisualPreferences>(key: K, value: unknown): VisualPreferences[K] {
  return typeof value === 'string' && (VISUAL_OPTIONS[key] as readonly string[]).includes(value)
    ? value as VisualPreferences[K] : DEFAULT_VISUAL[key];
}

export function storedVisualPreferences(): VisualPreferences {
  let stored: Record<string, unknown> = {};
  try {
    const current = globalThis.localStorage?.getItem(STORAGE_KEY);
    const value: unknown = JSON.parse(current ?? globalThis.localStorage?.getItem(LEGACY_KEY) ?? '{}');
    if (value && typeof value === 'object' && !Array.isArray(value)) stored = value as Record<string, unknown>;
    // Earlier clients saved Ember at first boot, even without a user choice.
    // Move that legacy default to neutral; an explicit choice here persists.
    if (!current && stored.accent === 'ember') stored.accent = 'neutral';
  } catch { /* malformed or unavailable storage falls back to default */ }
  return {
    accent: choice('accent', stored.accent), font: choice('font', stored.font),
    text: choice('text', stored.text), motion: choice('motion', stored.motion),
    contrast: choice('contrast', stored.contrast), panels: choice('panels', stored.panels), icons: choice('icons', stored.icons),
  };
}

export function applyVisualPreferences(value: VisualPreferences, root: HTMLElement = document.documentElement): void {
  for (const key of Object.keys(DEFAULT_VISUAL) as Array<keyof VisualPreferences>) {
    root.dataset['visual' + key[0]?.toUpperCase() + key.slice(1)] = choice(key, value[key]);
  }
  try { globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify(value)); } catch { /* still applies for this page */ }
}
