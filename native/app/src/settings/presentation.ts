import {useEffect, useSyncExternalStore} from 'react';
import {asyncStorageStore} from '../storage/asyncStorage';
import type {KeyValueStore} from '../storage/localStore';

export type SettingsPresentation = 'basic' | 'advanced';
export const SETTINGS_PRESENTATION_KEY = 'trycord.settings.presentation.v1';

export function createSettingsPresentation(storage: KeyValueStore) {
  let selected: SettingsPresentation = 'basic';
  let revision = 0;
  let loaded: Promise<void> | undefined;
  let writes = Promise.resolve();
  const observers = new Set<() => void>();
  const notify = () => observers.forEach(observe => observe());
  return {
    current: () => selected,
    subscribe(observe: () => void) {
      observers.add(observe);
      return () => {
        observers.delete(observe);
      };
    },
    load() {
      if (!loaded) {
        const requestedAt = revision;
        loaded = storage
          .get(SETTINGS_PRESENTATION_KEY)
          .then(value => {
            if (requestedAt !== revision || requestedAt !== 0 || value !== 'advanced')
              return;
            selected = value;
            notify();
          })
          .catch(() => {
            /* Keep Basic if the stored preference is unavailable. */
          });
      }
      return loaded;
    },
    set(value: SettingsPresentation) {
      ++revision;
      selected = value;
      notify();
      const write = writes.then(() => storage.set(SETTINGS_PRESENTATION_KEY, value));
      writes = write.catch(() => undefined);
      return write;
    },
  };
}

const presentation = createSettingsPresentation(asyncStorageStore);
export const setSettingsPresentation = presentation.set;

export function useSettingsPresentation(): SettingsPresentation {
  useEffect(() => {
    void presentation.load();
  }, []);
  return useSyncExternalStore(
    presentation.subscribe,
    presentation.current,
    presentation.current,
  );
}
