import { AdvancedSettings, SettingsPanel, SettingsPage } from '../features/settings/SettingsSurface';
import { useEffect, useState } from 'react';

import { Api, type HealthSummary, type InstanceSummary } from '../platform/api';
import { backendSource, backendUrl } from '../platform/config';
import { requestNativeInstancePicker, runningInNativeShell } from '../features/native/instanceBridge';
import { ConnectionSelector } from '../features/connection/ConnectionSelector';
import { Button, Notice } from '../ui/primitives';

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
    <SettingsPage title="Connection" summary="Choose which Trycord instance this client talks to and check whether it responds.">

      {error ? <Notice tone="bad">{error}</Notice> : null}

      <SettingsPanel id="address" title="Instance address" footer={runningInNativeShell() ? <Button tone="quiet" onClick={requestNativeInstancePicker}>Switch instance</Button> : undefined}>
        <ConnectionSelector />
        <ul className="tb-list">
          <li className="tb-list-row">
            <span className="tb-list-main">
              <span className="tb-list-title">{backendUrl()}</span>
              <span className="tb-list-sub">{SOURCE_WORD[backendSource()] || backendSource()}</span>
            </span>
          </li>
        </ul>
      </SettingsPanel>

      <AdvancedSettings title="Connection diagnostics"><SettingsPanel id="health" title="Instance health">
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
      </SettingsPanel></AdvancedSettings>
    </SettingsPage>
  );
}
