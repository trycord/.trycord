import { useSyncExternalStore } from 'react';
import { currentLocale, localeRevision, onLocaleChange, t } from '../../packages/locale.js';

export function useTranslation() {
  useSyncExternalStore(onLocaleChange, localeRevision, localeRevision);
  return { t, locale: currentLocale() };
}
