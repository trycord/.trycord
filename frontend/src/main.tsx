import { StrictMode, Suspense, useState } from 'react';
import { createRoot } from 'react-dom/client';

import { installInterfaceSounds } from './platform/interfaceSounds';
import { BackendAvailabilityNotice } from './app/BackendAvailabilityNotice';
import { App } from './app/App';
import { AppRouteLoading } from './app/RouteLoading';
import { AppLoadBoundary } from './app/AppLoadBoundary';
import { NativeInstanceGate } from './features/native/NativeInstanceGate';
import { NativeLaunch } from './features/native/NativeLaunch';
import { installNativeExternalLinks, instancePickerRequested, nativeInvoke, runningInNativeShell } from './features/native/instanceBridge';
import { renderAppearancePreset, storedAppearancePreset, WINTER_FROST_START, WINTER_FROST_END } from './platform/appearancePreset';
import { applyDensity, storedDensity } from './platform/appearance';
import { applyPersonalPalette, readPersonalPalette } from './platform/personalPalette';
import { applyTheme, storedTheme, watchSystemTheme } from './platform/theme';
import { applyVisualPreferences, storedVisualPreferences } from './platform/visualPreferences';
import './styles/tokens.css';
import './styles/base.css';
import './styles/visual-preferences.css';
import './styles/appearance-presets.css';
import './styles/frosted.css';
import './styles/workspace-light.css';
import './styles/personal-palette.css';
import './styles/reference-layout.css';
import './styles/mobile-atlas.css';
import './styles/touch-inputs.css';
import './styles/emberglass.css';

// The reader's density and theme are on the root before the first paint.
const systemColors = typeof window.matchMedia === 'function'
  ? window.matchMedia('(prefers-color-scheme: light)') : null;
function refreshAppearancePreset() {
  const preset = storedAppearancePreset();
  if (document.documentElement.dataset.appearancePreset === preset) return;
  renderAppearancePreset(preset);
  applyDensity(storedDensity(undefined, preset), document.documentElement, undefined, preset);
  applyTheme(storedTheme(), document.documentElement, systemColors?.matches);
}
refreshAppearancePreset();
applyVisualPreferences(storedVisualPreferences());
if (systemColors) watchSystemTheme(systemColors);

// Apply both boundaries to a tab kept open over the release window. On
// mobile a suspended timer may fire late, so also refresh on foreground.
let appearanceBoundaryTimer: ReturnType<typeof setTimeout>;
function scheduleAppearanceBoundary() {
  clearTimeout(appearanceBoundaryTimer);
  const now = Date.now();
  const next = now < WINTER_FROST_START ? WINTER_FROST_START : now < WINTER_FROST_END ? WINTER_FROST_END : null;
  if (next === null) return;
  appearanceBoundaryTimer = setTimeout(() => {
    refreshAppearancePreset();
    scheduleAppearanceBoundary();
  }, Math.min(next - now, 2_147_483_647));
}
scheduleAppearanceBoundary();
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') refreshAppearancePreset();
});
applyPersonalPalette(readPersonalPalette());

const mount = document.getElementById('root');
if (!mount) throw new Error('The root element is missing from index.html.');
installInterfaceSounds(mount);

const nativeShell = runningInNativeShell();
if (nativeShell) installNativeExternalLinks();

function PackagedTrycord() {
  const [launched, setLaunched] = useState(instancePickerRequested);
  if (!launched) return <NativeLaunch invoke={nativeInvoke} onReady={() => setLaunched(true)} />;
  return <NativeInstanceGate><App /></NativeInstanceGate>;
}

createRoot(mount).render(
  <StrictMode>
    <AppLoadBoundary>
      <Suspense fallback={<AppRouteLoading />}>
        {nativeShell ? <PackagedTrycord /> : <App />}
      </Suspense>
      <BackendAvailabilityNotice />
    </AppLoadBoundary>
  </StrictMode>,
);
