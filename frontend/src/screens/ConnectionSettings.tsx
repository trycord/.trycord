// The connection, rebuilt from zero: which backend this client speaks to,
// where that answer came from, and whether it is answering.

import { useEffect, useState } from 'react';

import { Api, type HealthSummary, type InstanceSummary } from '../platform/api';
import { backendSource, backendUrl } from '../platform/config';
import { requestNativeInstancePicker, runningInNativeShell } from '../features/native/instanceBridge';
import { Button, Card, Notice } from '../ui/primitives';

function message(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong.';
}

const SOURCE_WORD: Record<string, string> = {
  stored: 'chosen in this browser',
  static: 'set by this build',
  origin: 'the address that served the page',
  default: 'the hosted default',
};

export function ConnectionSettings() {
  const [instance, setInstance] = useState<InstanceSummary | null>(null);
  const [health, setHealth] = useState<HealthSummary | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    Promise.all([Api.instance(), Api.health()])
      .then(([details, status]) => {
        if (!live) return;
        setInstance(details);
        setHealth(status);
      })
      .catch((e: unknown) => { if (live) setError(message(e)); });
    return () => { live = false; };
  }, []);

  return (
    <main className="tb-page">
      <header className="tb-page-head">
        <div>
          <p className="tb-kicker">Preferences</p>
          <h1 className="tb-title">Connection</h1>
          <p className="tb-lede">Which backend this client speaks to, and how healthy it is.</p>
        </div>
      </header>

      {error ? <Notice tone="bad">{error}</Notice> : null}

      <Card title="The address" footer={runningInNativeShell() ? <Button tone="quiet" onClick={requestNativeInstancePicker}>Switch instance</Button> : undefined}>
        <ul className="tb-list">
          <li className="tb-list-row">
            <span className="tb-list-main">
              <span className="tb-list-title">{backendUrl()}</span>
              <span className="tb-list-sub">{SOURCE_WORD[backendSource()] || backendSource()}</span>
            </span>
          </li>
        </ul>
      </Card>

      <Card title="The instance">
        {instance === null && !error ? (
          <p className="tb-muted" role="status">Asking the instance…</p>
        ) : (
          <ul className="tb-list">
            <li className="tb-list-row">
              <span className="tb-list-main">
                <span className="tb-list-title">{instance?.name || 'This instance'}</span>
                <span className="tb-list-sub">build {instance?.version || '—'}</span>
              </span>
            </li>
            <li className="tb-list-row">
              <span className="tb-list-main">
                <span className="tb-list-title">{health ? 'The instance answers' : 'No health answer'}</span>
                <span className="tb-list-sub">
                  {[health?.status, health?.version, health?.database ? 'database ' + health.database : null]
                    .filter(Boolean).join(' · ') || 'It did not report its state.'}
                </span>
              </span>
            </li>
          </ul>
        )}
      </Card>
    </main>
  );
}
