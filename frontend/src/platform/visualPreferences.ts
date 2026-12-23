export const VISUAL_OPTIONS = {
  accent: ['neutral', 'ember', 'teal', 'violet'],
  font: ['trycord', 'system', 'mono'],
  text: ['normal', 'large', 'largest'],
  motion: ['system', 'reduced'],
  contrast: ['standard', 'high'],
  panels: ['solid', 'soft', 'custom'],
  effects: ['minimal', 'balanced', 'enhanced', 'ultra', 'custom'],
  profileEffects: ['show', 'hide'],
  illumination: ['off', 'low', 'auto', 'high'],
  workspaceSeam: ['on', 'off'],
  icons: ['standard', 'large'],
} as const;

type VisualOptions = { [K in keyof typeof VISUAL_OPTIONS]: (typeof VISUAL_OPTIONS)[K][number] };
export type VisualPreferences = VisualOptions & { glassTransparency: number; effectsBlur: number };
export const GLASS_TRANSPARENCY_MAX = 80;
export const EFFECTS_BLUR_MAX = 16;
export const DEFAULT_VISUAL: VisualPreferences = {
  accent: 'ember', font: 'trycord', text: 'normal', motion: 'system',
  contrast: 'standard', panels: 'soft', icons: 'standard', glassTransparency: 14, effects: 'balanced', effectsBlur: 9, profileEffects: 'show', illumination: 'auto', workspaceSeam: 'on',
};
const STORAGE_KEY = 'trycord.appearance.visual.v2';
const LEGACY_KEY = 'trycord.appearance.visual.v1';

function choice<K extends keyof VisualOptions>(key: K, value: unknown): VisualOptions[K] {
  return typeof value === 'string' && (VISUAL_OPTIONS[key] as readonly string[]).includes(value)
    ? value as VisualOptions[K] : DEFAULT_VISUAL[key];
}

function transparency(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.max(0, Math.min(GLASS_TRANSPARENCY_MAX, Math.round(value)))
    : DEFAULT_VISUAL.glassTransparency;
}

function blur(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.max(0, Math.min(EFFECTS_BLUR_MAX, Math.round(value)))
    : DEFAULT_VISUAL.effectsBlur;
}


export function storedVisualPreferences(): VisualPreferences {
  let stored: Record<string, unknown> = {};
  try {
    const current = globalThis.localStorage?.getItem(STORAGE_KEY);
    const value: unknown = JSON.parse(current ?? globalThis.localStorage?.getItem(LEGACY_KEY) ?? '{}');
    if (value && typeof value === 'object' && !Array.isArray(value)) stored = value as Record<string, unknown>;
  } catch { /* malformed or unavailable storage falls back to default */ }
  return {
    accent: choice('accent', stored.accent), font: choice('font', stored.font),
    text: choice('text', stored.text), motion: choice('motion', stored.motion),
    contrast: choice('contrast', stored.contrast), panels: choice('panels', stored.panels), icons: choice('icons', stored.icons),
    glassTransparency: transparency(stored.glassTransparency),
    effects: choice('effects', stored.effects), effectsBlur: blur(stored.effectsBlur),
    profileEffects: choice('profileEffects', stored.profileEffects),
    illumination: choice('illumination', stored.illumination),
    workspaceSeam: choice('workspaceSeam', stored.workspaceSeam),
  };
}

export function applyVisualPreferences(value: VisualPreferences, root: HTMLElement = document.documentElement, persist = true): void {
  const saved = { ...value, glassTransparency: transparency(value.glassTransparency), effectsBlur: blur(value.effectsBlur) };
  for (const key of Object.keys(VISUAL_OPTIONS) as Array<keyof VisualOptions>) {
    const next = choice(key, value[key]);
    root.dataset['visual' + key[0]?.toUpperCase() + key.slice(1)] = next;
    // Keep an invalid legacy caller value from being saved as a new choice.
    Object.assign(saved, { [key]: next });
  }
  root.style.setProperty('--glass-custom-coverage', String(100 - saved.glassTransparency) + '%');
  root.style.setProperty('--eg-custom-blur', saved.effectsBlur + 'px');
  // Save-Data is a request to avoid costly effects; it never replaces the
  // chosen surface in storage. CSS also handles system transparency/motion.
  const connection = (globalThis.navigator as Navigator & { connection?: { saveData?: boolean } } | undefined)?.connection;
  if (connection?.saveData) root.dataset.visualGlassQuality = 'low';
  else delete root.dataset.visualGlassQuality;
  if (persist) { try { globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify(saved)); } catch { /* still applies for this page */ } }
}
