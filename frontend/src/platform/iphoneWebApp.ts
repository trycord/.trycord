import { useSyncExternalStore } from 'react';
import { runningInNativeShell } from '../features/native/instanceBridge';

type LaunchContext = {
  userAgent?: string;
  standaloneDisplay?: boolean;
  appleStandalone?: boolean;
  nativeShell?: boolean;
};

/** Presentation only. This must not route, grant capabilities, or identify
 * a person. Match an explicit iPhone, never a width or iPad's desktop UA. */
export function isIPhoneWebApp({
  userAgent = '', standaloneDisplay, appleStandalone, nativeShell,
}: LaunchContext): boolean {
  return !nativeShell && /\biPhone\b/i.test(userAgent)
    && (/\bMobile\//i.test(userAgent) || /\biPhone OS\b/i.test(userAgent))
    && !/\biPad\b/i.test(userAgent)
    && (standaloneDisplay === true || appleStandalone === true);
}

const display = '(display-mode: standalone)';

function liveSelection(): boolean {
  if (typeof window === 'undefined') return false;
  const device = window.navigator as Navigator & { standalone?: boolean };
  return isIPhoneWebApp({
    userAgent: device.userAgent,
    standaloneDisplay: window.matchMedia?.(display).matches,
    appleStandalone: device.standalone,
    nativeShell: runningInNativeShell(),
  });
}

function subscribe(update: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const mode = window.matchMedia?.(display);
  if (mode?.addEventListener) mode.addEventListener('change', update);
  else mode?.addListener?.(update); // older WebKit
  window.addEventListener('pageshow', update);
  return () => {
    if (mode?.removeEventListener) mode.removeEventListener('change', update);
    else mode?.removeListener?.(update);
    window.removeEventListener('pageshow', update);
  };
}

const regularShell = () => false;

export function useIPhoneWebApp(): boolean {
  return useSyncExternalStore(subscribe, liveSelection, regularShell);
}
