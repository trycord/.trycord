import { useId, useState } from 'react';
import { backendUrl, connectionEndpoints, readStored, setApiUrl } from '../../platform/config';
import { readToken } from '../../platform/token';
import { requestNativeInstancePicker, runningInNativeShell } from '../native/instanceBridge';
import './connection-selector.css';

export function instanceSignIn(value: string): string | null {
  const clean = value.trim();
  if (!/^https?:\/\/[^/?#\\\s]+\/?$/i.test(clean)) return null;
  try {
    const url = new URL(clean);
    const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    if ((url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback)) || url.username || url.password) return null;
    return url.origin + '/login';
  } catch { return null; }
}

const host = (address: string) => {
  try { return new URL(address).host; } catch { return address; }
};

export function ConnectionSelector({ disabled = false, recoveringSession = false, placement = 'settings' }: {
  disabled?: boolean; recoveringSession?: boolean; placement?: 'settings' | 'sign-in';
}) {
  const [error, setError] = useState(false);
  const [address, setAddress] = useState('');
  const [visited, setVisited] = useState(false);
  const addressId = useId();
  const endpoints = connectionEndpoints();
  // A failed session lookup can leave the issuing origin's token intact.
  // Let hosted sign-in recover from a dead pinned endpoint without copying it.
  const recoveringHosted = recoveringSession && endpoints.length > 0 && !runningInNativeShell();
  if (readToken() && !recoveringHosted) return null;

  if (runningInNativeShell()) return <div className="tc-instance-switch">
    <button type="button" className="tc-instance-trigger" disabled={disabled} onClick={requestNativeInstancePicker}>
      Switch instance <span aria-hidden="true">→</span>
    </button>
  </div>;

  const chosen = readStored() || '';
  const hostedPicker = endpoints.length ? <div className="tc-endpoint-field">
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
  </div> : null;

  if (placement === 'settings' && hostedPicker) return hostedPicker;
  const destination = instanceSignIn(address);
  return <details className={'tc-instance-switch' + (placement === 'sign-in' ? ' tc-instance-switch--signin' : '')}
    onToggle={event => {
      if (!event.currentTarget.open) { setAddress(''); setVisited(false); }
    }}>
    <summary className="tc-instance-trigger">
      {placement === 'sign-in' ? 'Connecting to another instance?' : 'Switch instance'}
      <span aria-hidden="true">→</span>
    </summary>
    <div className="tc-auth-switch">
      <label htmlFor={addressId}>{placement === 'sign-in' ? 'Instance URL' : 'Instance address'}</label>
      <input id={addressId} value={address} disabled={disabled} className="ui-input" type="url" inputMode="url"
        autoComplete="url" autoCapitalize="off" spellCheck={false} placeholder="https://chat.example.com"
        aria-invalid={visited && !!address.trim() && !destination ? true : undefined}
        aria-describedby={addressId + '-hint'}
        onChange={event => setAddress(event.currentTarget.value)} onBlur={() => setVisited(true)} />
      <p id={addressId + '-hint'}>Enter the instance’s HTTPS address with no path. Localhost can use HTTP.</p>
      <p>Opens that instance’s own sign-in page. Your password and session stay here.</p>
      {destination && !disabled ? <a href={destination} rel="noreferrer" referrerPolicy="no-referrer">
        Open {host(destination)} sign-in <span aria-hidden="true">→</span>
      </a> : null}
      {hostedPicker ? <div className="tc-auth-switch-hosted">{hostedPicker}</div> : null}
    </div>
  </details>;
}
