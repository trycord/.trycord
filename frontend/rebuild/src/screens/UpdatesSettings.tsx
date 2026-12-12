// This build, rebuilt from zero. It says what is running and where updates
// come from; it offers no update button, because a self-hosted instance is
// updated by whoever runs it.

import { useEffect, useState } from 'react';

import { Api, type InstanceSummary } from '../platform/api';
import { Card, Notice } from '../ui/primitives';

export function UpdatesSettings() {
  const [instance, setInstance] = useState<InstanceSummary | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    Api.instance()
      .then((details) => { if (live) setInstance(details); })
      .catch((e: unknown) => {
        if (live) setError(e instanceof Error ? e.message : 'The build could not be read.');
      });
    return () => { live = false; };
  }, []);

  return (
    <main className="tb-page">
      <header className="tb-page-head">
        <div>
          <p className="tb-kicker">Preferences</p>
          <h1 className="tb-title">This build</h1>
          <p className="tb-lede">What is running, and how fresh it is.</p>
        </div>
      </header>

      {error ? <Notice tone="bad">{error}</Notice> : null}

      <Card title="The build">
        {instance === null && !error ? (
          <p className="tb-muted" role="status">Reading the build…</p>
        ) : (
          <ul className="tb-list">
            <li className="tb-list-row">
              <span className="tb-list-main">
                <span className="tb-list-title">{instance?.version || 'Unknown version'}</span>
                <span className="tb-list-sub">reported by the instance</span>
              </span>
            </li>
            <li className="tb-list-row">
              <span className="tb-list-main">
                <span className="tb-list-title">{instance?.name || 'This instance'}</span>
              </span>
            </li>
          </ul>
        )}
        <p className="tb-muted">
          Trycord is self-hosted: updates are carried by whoever runs this
          instance, not by an app store. This page says what is running, so a
          question to the operators can name it.
        </p>
      </Card>
    </main>
  );
}
