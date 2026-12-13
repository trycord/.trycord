import { useSyncExternalStore } from 'react';

export type SettingsPresentation = 'basic' | 'advanced';
export const SETTINGS_PRESENTATION_KEY = 'trycord.settings.presentation.v1';
const CHANGE_EVENT = 'trycord:settings-presentation';
let temporary: SettingsPresentation | undefined;

function current(): SettingsPresentation {
  if (temporary) return temporary;
  try {
    return localStorage.getItem(SETTINGS_PRESENTATION_KEY) === 'advanced' ? 'advanced' : 'basic';
  } catch { return 'basic'; }
}

function listen(update: () => void) {
  function onStorage(event: StorageEvent) {
    if (event.key === SETTINGS_PRESENTATION_KEY || event.key === null) { temporary = undefined; update(); }
  }
  window.addEventListener(CHANGE_EVENT, update);
  window.addEventListener('storage', onStorage);
  return () => {
    window.removeEventListener(CHANGE_EVENT, update);
    window.removeEventListener('storage', onStorage);
  };
}

export function setSettingsPresentation(value: SettingsPresentation) {
  try { localStorage.setItem(SETTINGS_PRESENTATION_KEY, value); temporary = undefined; }
  catch { temporary = value; }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

export function useSettingsPresentation(): SettingsPresentation {
  return useSyncExternalStore(listen, current, () => 'basic');
}
