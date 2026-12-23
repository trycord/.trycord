// The theme choice: dark, light, or what the system asks for.
//
// The canonical token library already answers both palettes through
// `data-theme` on the root element, so the job here is only to decide which
// one is in force and remember the reader's choice. No colours are defined in
// this module - the tokens stay the one source of the visual identity.

export type ThemeChoice = 'dark' | 'light' | 'system';
export type ResolvedTheme = 'dark' | 'light';

// Separate from the classic client’s theme IDs under trycord.theme.
const STORAGE_KEY = 'trycord.appearance.theme';

export function resolveTheme(choice: ThemeChoice, prefersLight: boolean): ResolvedTheme {
  if (choice === 'system') return prefersLight ? 'light' : 'dark';
  return choice;
}

export function storedTheme(): ThemeChoice {
  try {
    const value = globalThis.localStorage?.getItem(STORAGE_KEY);
    if (value === 'light' || value === 'system') return value;
  } catch { /* storage disabled: the default is the honest answer */ }
  return 'dark';
}

export function applyTheme(
  choice: ThemeChoice,
  root: HTMLElement = document.documentElement,
  prefersLight = false,
  persist = true,
): ResolvedTheme {
  const resolved = root.dataset.appearancePreset === 'paper' ? 'light'
    : ['slate', 'frost'].includes(root.dataset.appearancePreset ?? '') ? 'dark' : resolveTheme(choice, prefersLight);
  root.dataset.theme = resolved;
  root.dataset.themeChoice = choice;
  if (persist) { try { globalThis.localStorage?.setItem(STORAGE_KEY, choice); } catch { /* session only */ } }
  return resolved;
}

// Keep following the device even when Appearance isn't on screen.
export function watchSystemTheme(media: MediaQueryList, root: HTMLElement = document.documentElement): () => void {
  const update = () => {
    if (root.dataset.themeChoice === 'system' && !['slate', 'frost', 'paper'].includes(root.dataset.appearancePreset ?? '')) {
      root.dataset.theme = resolveTheme('system', media.matches);
    }
  };
  if (typeof media.addEventListener === 'function') {
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }
  media.addListener(update);
  return () => media.removeListener(update);
}
