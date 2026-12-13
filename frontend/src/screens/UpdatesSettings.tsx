import { SettingsPanel, SettingsPage } from '../features/settings/SettingsSurface';
// Self-hosted updates are installed by the instance operator.

import { useEffect, useState } from 'react';

import { Api, type InstanceSummary } from '../platform/api';
import { Notice } from '../ui/primitives';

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
    <SettingsPage title="Updates" summary="See what version this instance is running and how updates are installed.">

      {error ? <Notice tone="bad">{error}</Notice> : null}

      <SettingsPanel id="build" title="Instance build">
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
      </SettingsPanel>
    </SettingsPage>
  );
}
