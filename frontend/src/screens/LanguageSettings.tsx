import { SettingsPanel, SettingsPage } from '../features/settings/SettingsSurface';
import { useEffect, useState } from 'react';

import { Api, type LocalisationLocale } from '../platform/api';
import { useTranslation } from '../platform/useTranslation';
import { setPreference } from '../../packages/locale.js';
import { Button, Notice } from '../ui/primitives';

function message(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Try again.';
}

export function LanguageSettings() {
  const { t, locale: effectiveLocale } = useTranslation();
  const [locales, setLocales] = useState<LocalisationLocale[] | null>(null);
  const [current, setCurrent] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    Promise.all([Api.localisationLocales(), Api.localisationPreference()])
      .then(([list, preference]) => {
        if (!live) return;
        const rows = Array.isArray(list) ? list : (list?.locales || []);
        setLocales(rows);
        setCurrent(preference?.locale || preference?.language || null);
      })
      .catch((e: unknown) => { if (live) setError(message(e)); });
    return () => { live = false; };
  }, []);

  async function choose(code: string): Promise<void> {
    if (busy) return;
    setBusy(code);
    setError(null);
    setNote(false);
    try {
      await setPreference(code);
      setCurrent(code);
      setNote(true);
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(null);
    }
  }

  return (
    <SettingsPage title={t('language.title', 'Language')} summary={t('language.summary', 'Choose your interface language.')}>

      {error ? <Notice tone="bad">{error}</Notice> : null}
      {note ? <Notice tone="good">{t('language.saved', 'Language updated.')}</Notice> : null}

      <SettingsPanel id="languages" title={t('language.available', 'Available languages')}>
        {locales === null ? (
          <p className="tb-muted" role="status">{t('language.loading', 'Reading the languages…')}</p>
        ) : locales.length === 0 ? (
          <p className="tb-muted">{t('language.empty', 'No additional languages are available.')}</p>
        ) : (
          <ul className="tb-list">
            {locales.map((locale) => {
              const code = locale.code || locale.locale;
              if (!code) return null;
              const label = locale.label || locale.name || code;
              const inUse = code === (current || effectiveLocale);
              return (
                <li key={code} className="tb-list-row">
                  <span className="tb-list-main">
                    <span className="tb-list-title">
                      {label}
                      {locale.nativeName && locale.nativeName !== label ? ' · ' + locale.nativeName : ''}
                    </span>
                    <span className="tb-list-sub">{code}</span>
                  </span>
                  <Button
                    tone={inUse ? 'primary' : 'quiet'}
                    aria-pressed={inUse}
                    disabled={inUse || !!busy}
                    onClick={() => void choose(code)}
                  >
                    {inUse ? t('language.selected', 'In use') : busy === code ? t('language.changing', 'Setting…') : t('language.choose', 'Use')}
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
      </SettingsPanel>
    </SettingsPage>
  );
}
