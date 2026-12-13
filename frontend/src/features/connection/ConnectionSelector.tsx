import { useState } from 'react';

import { backendUrl, connectionEndpoints, readStored, setApiUrl } from '../../platform/config';
import { runningInNativeShell } from '../native/instanceBridge';
import './connection-selector.css';

export function ConnectionSelector({ disabled = false }: { disabled?: boolean }) {
  const [error, setError] = useState(false);
  const endpoints = connectionEndpoints();
  if (!endpoints.length || runningInNativeShell()) return null;
  const chosen = readStored() || '';
  const host = (address: string) => {
    try { return new URL(address).host; } catch { return address; }
  };

  return <div className="tc-endpoint-field">
    <label>
      Connection endpoint{' '}
      <select value={chosen} disabled={disabled} onChange={(event) => {
        const next = event.target.value || null;
        if (next !== null && !endpoints.includes(next)) return;
        setApiUrl(next);
        if (readStored() === next) window.location.reload();
        else setError(true);
      }}>
        <option value="">Automatic · currently {host(backendUrl())}</option>
        {chosen && !endpoints.includes(chosen) ? <option value={chosen}>Custom endpoint</option> : null}
        {endpoints.map((endpoint, index) => <option key={endpoint} value={endpoint}>
          {host(endpoint)} ({index === 0 ? 'primary' : 'backup'})
        </option>)}
      </select>
    </label>
    {error ? <p role="alert">This browser couldn’t save your endpoint choice.</p> : null}
  </div>;
}
