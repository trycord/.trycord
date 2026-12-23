// @ts-ignore -- shared pure classic theme validator is JavaScript.
import { validateThemePackage } from '../../packages/theme.js';
const validateClassicTheme = validateThemePackage as (raw: unknown) => {
  theme: { schemaVersion: number; name: string; version: string; tokens: Record<string, string> } | null;
  problems: string[];
};

export const PALETTE_KEYS = ['accent', 'pg', 'base', 'txt'] as const;
export type PaletteKey = (typeof PALETTE_KEYS)[number];
export type Palette = Record<PaletteKey, string>;
export interface PersonalPalette { name: string; version: string; tokens: Palette }
export const EMBER_PALETTE: Palette = { accent: '#ff4d24', pg: '#121316', base: '#22242b', txt: '#f6f5f3' };
const LIGHT_PALETTE: Palette = { accent: '#aa311c', pg: '#f4f5f7', base: '#ffffff', txt: '#1b1c21' };
const STORE = 'trycord.appearance.personal-palette.v1';

export function builtinPalette(): Palette {
  return typeof document !== 'undefined' && document.documentElement.dataset.theme === 'light' ? LIGHT_PALETTE : EMBER_PALETTE;
}

// The classic package permits colour syntax, never a CSS rule. Normalize
// every value so alpha, variables, and browser-dependent tokens can't sneak
// into the page or make the contrast check meaningless.
export function opaqueColor(value: string): string | null {
  const clean = value.trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(clean)) return clean;
  if (/^#[0-9a-f]{3}$/.test(clean)) return '#' + [...clean.slice(1)].map(c => c.repeat(2)).join('');
  if (/^#[0-9a-f]{6}ff$/.test(clean)) return clean.slice(0, 7);
  if (/^#[0-9a-f]{3}f$/.test(clean)) return opaqueColor(clean.slice(0, 4));
  if (!/^(rgb|rgba|hsl|hsla)\([0-9\s.,%/+\-a-z]+\)$/.test(clean)
    || typeof document === 'undefined' || typeof CSS === 'undefined' || !CSS.supports('color', clean)) return null;
  try {
    const context = document.createElement('canvas').getContext('2d');
    if (!context) return null;
    context.fillStyle = '#010203';
    context.fillStyle = clean;
    const output = context.fillStyle;
    return /^#[0-9a-f]{6}$/.test(output) ? output : null;
  } catch { return null; }
}

function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map(i => {
    const s = parseInt(hex.slice(i, i + 2), 16) / 255;
    return s <= .04045 ? s / 12.92 : ((s + .055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return .2126 * r + .7152 * g + .0722 * b;
}
export function contrast(a: string, b: string): number {
  const aa = luminance(a), bb = luminance(b);
  return (Math.max(aa, bb) + .05) / (Math.min(aa, bb) + .05);
}

export function accentInk(hex: string): string {
  return contrast(hex, '#000000') >= contrast(hex, '#ffffff') ? '#000000' : '#ffffff';
}

export function checkPersonalPackage(raw: unknown, fallback: Palette = EMBER_PALETTE): { palette?: PersonalPalette; problems: string[] } {
  const result = validateClassicTheme(raw);
  if (!result.theme) return { problems: result.problems };
  const tokens = { ...fallback };
  const problems: string[] = [];
  for (const key of PALETTE_KEYS) {
    const given = result.theme.tokens[key] ?? tokens[key];
    const value = opaqueColor(given);
    if (!value) problems.push(key + ' must be an opaque colour.');
    else tokens[key] = value;
  }
  if (!problems.length && (contrast(tokens.txt, tokens.pg) < 4.5 || contrast(tokens.txt, tokens.base) < 4.5)) {
    problems.push('Text needs at least 4.5:1 contrast on both the background and surface.');
  }
  if (!problems.length && (contrast(tokens.accent, tokens.pg) < 3 || contrast(tokens.accent, tokens.base) < 3)) {
    problems.push('The accent needs at least 3:1 contrast on both surfaces so focus and controls stay visible.');
  }
  return problems.length ? { problems } : { palette: { name: result.theme.name, version: result.theme.version, tokens }, problems };
}

export function readPersonalPalette(): PersonalPalette | null {
  try {
    const raw = localStorage.getItem(STORE);
    if (!raw) return null;
    return checkPersonalPackage(JSON.parse(raw)).palette ?? null;
  } catch { return null; }
}

export function applyPersonalPalette(palette: PersonalPalette | null, root = document.documentElement): void {
  if (palette) {
    root.dataset.personalPalette = contrast(palette.tokens.pg, '#ffffff') < 4.5 ? 'light' : 'dark';
    for (const key of PALETTE_KEYS) root.style.setProperty('--personal-' + key, palette.tokens[key]);
    root.style.setProperty('--personal-ink', accentInk(palette.tokens.accent));
  } else {
    delete root.dataset.personalPalette;
    for (const key of [...PALETTE_KEYS, 'ink']) root.style.removeProperty('--personal-' + key);
  }
}

export function savePersonalPalette(palette: PersonalPalette | null): void {
  if (palette) localStorage.setItem(STORE, JSON.stringify({ schemaVersion: 1, ...palette }));
  else localStorage.removeItem(STORE);
  applyPersonalPalette(palette);
}
