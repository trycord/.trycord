// Language, rebuilt from zero on the real localisation routes.
//
// The instance answers which locales it serves and which one this account
// chose; choosing writes the preference. A locale the server does not list is
// never offered, and the current one is marked rather than guessed.

import { useEffect, useState } from 'react';

import { Api, type LocalisationLocale } from '../platform/api';
import { Button, Card, Notice } from '../ui/primitives';

function message(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Try again.';
}

export function LanguageSettings() {
  const [locales, setLocales] = useState<LocalisationLocale[] | null>(null);
  const [current, setCurrent] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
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

  async function choose(locale: LocalisationLocale): Promise<void> {
    setBusy(locale.code);
    setError(null);
    setNote(null);
    try {
      await Api.setLocalisationPreference({ locale: locale.code });
      setCurrent(locale.code);
      setNote('The language is set to ' + (locale.label || locale.name || locale.code) + '.');
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(null);
    }
  }

  return (
    <main className="tb-page">
      <header className="tb-page-head">
        <div>
          <p className="tb-kicker">Preferences</p>
          <h1 className="tb-title">Language</h1>
          <p className="tb-lede">The words and formats this instance gives you.</p>
        </div>
      </header>

      {error ? <Notice tone="bad">{error}</Notice> : null}
      {note ? <Notice tone="good">{note}</Notice> : null}

      <Card title="Available languages">
        {locales === null ? (
          <p className="tb-muted" role="status">Reading the languages…</p>
        ) : locales.length === 0 ? (
          <p className="tb-muted">This instance serves its own words only.</p>
        ) : (
          <ul className="tb-list">
            {locales.map((locale) => {
              const label = locale.label || locale.name || locale.code;
              const inUse = locale.code === current;
              return (
                <li key={locale.code} className="tb-list-row">
                  <span className="tb-list-main">
                    <span className="tb-list-title">
                      {label}
                      {locale.nativeName && locale.nativeName !== label ? ' · ' + locale.nativeName : ''}
                    </span>
                    <span className="tb-list-sub">{locale.code}</span>
                  </span>
                  <Button
                    tone={inUse ? 'primary' : 'quiet'}
                    aria-pressed={inUse}
                    disabled={inUse || busy === locale.code}
                    onClick={() => void choose(locale)}
                  >
                    {inUse ? 'In use' : busy === locale.code ? 'Setting…' : 'Use'}
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </main>
  );
}
