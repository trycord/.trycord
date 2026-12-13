import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import { App } from './app/App';
import { NativeInstanceGate } from './features/native/NativeInstanceGate';
import { installNativeExternalLinks, runningInNativeShell } from './features/native/instanceBridge';
import { applyDensity, storedDensity } from './platform/appearance';
import { applyPersonalPalette, readPersonalPalette } from './platform/personalPalette';
import { applyTheme, storedTheme, watchSystemTheme } from './platform/theme';
import { applyVisualPreferences, storedVisualPreferences } from './platform/visualPreferences';
import './styles/tokens.css';
import './styles/base.css';
import './styles/visual-preferences.css';
import './styles/frosted.css';
import './styles/personal-palette.css';
import './styles/reference-layout.css';
import './styles/mobile-atlas.css';

// The reader's density and theme are on the root before the first paint.
applyDensity(storedDensity());
applyVisualPreferences(storedVisualPreferences());
const systemColors = typeof window.matchMedia === 'function'
  ? window.matchMedia('(prefers-color-scheme: light)') : null;
applyTheme(storedTheme(), document.documentElement, systemColors?.matches);
if (systemColors) watchSystemTheme(systemColors);
applyPersonalPalette(readPersonalPalette());

const mount = document.getElementById('root');
if (!mount) throw new Error('The root element is missing from index.html.');

const nativeShell = runningInNativeShell();
if (nativeShell) installNativeExternalLinks();

createRoot(mount).render(
  <StrictMode>
    {nativeShell ? <NativeInstanceGate><App /></NativeInstanceGate> : <App />}
  </StrictMode>,
);
