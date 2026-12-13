import { SettingsPanel, SettingsPage } from '../features/settings/SettingsSurface';
import { useCallback, useEffect, useRef, useState } from 'react';
import { backendUrl } from '../platform/config';
import { encryptionSettings as keys, type EncryptionDevice } from '../platform/legacy';
import { session } from '../platform/session';
import { useStore } from '../platform/useStore';
import { Dialog } from '../ui/overlays';
import { Button, Notice } from '../ui/primitives';

type Snapshot = Awaited<ReturnType<typeof keys.inspect>>;
const reason = (error: unknown) => error instanceof Error ? error.message : 'The encryption request could not be completed.';
const fingerprint = (value?: string) => value?.match(/.{1,8}/g)?.join(' ').toUpperCase() || 'Unavailable';

export function EncryptionSettings() {
  const account = useStore(session).user;
  return account ? <DeviceSettings key={account.id} viewerId={account.id} /> : null;
}

function DeviceSettings({ viewerId }: { viewerId: string }) {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [readError, setReadError] = useState('');
  const [actionError, setActionError] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [secret, setSecret] = useState('');
  const closeSecret = useCallback(() => setSecret(''), []);
  const [revoke, setRevoke] = useState<EncryptionDevice | null>(null);
  const [peer, setPeer] = useState('');
  const [number, setNumber] = useState<{ peer: string; key: string; display: string; digits: string; compared: string | null } | null>(null);
  const recoveryField = useRef<HTMLInputElement>(null);
  const fetchVersion = useRef(0);

  const refresh = useCallback(async () => {
    const version = ++fetchVersion.current;
    setReadError('');
    try {
      const current = await keys.inspect(viewerId);
      if (fetchVersion.current === version) setSnapshot(current);
    } catch (error) {
      if (fetchVersion.current === version) setReadError(reason(error));
    }
  }, [viewerId]);
  useEffect(() => {
    void refresh();
    return () => { fetchVersion.current++; };
  }, [refresh]);

  async function act(work: () => Promise<void>, success?: string, reload = false) {
    if (busy) return;
    setBusy(true);
    setActionError('');
    setStatus('');
    try {
      await work();
      if (success) setStatus(success);
      if (reload) await refresh();
    } catch (error) { setActionError(reason(error)); }
    finally { setBusy(false); }
  }
  async function compare() {
    const target = peer.trim();
    if (!target || target === viewerId) {
      setActionError('Enter the other person’s user ID.');
      return;
    }
    await act(async () => {
      const result = await keys.safety(viewerId, target);
      const key = 'trycord.appearance.e2ee-verified:' + JSON.stringify([backendUrl(), viewerId, target]);
      let compared: string | null = null;
      try { compared = localStorage.getItem(key); } catch { /* comparison still works */ }
      setNumber({ ...result, peer: target, key, compared });
    });
  }

  return <SettingsPage title="Encryption" summary="Manage devices, compare safety numbers, and recover backed-up keys." links={[{ id: 'browser', name: 'This browser' }, { id: 'devices', name: 'Devices' }, { id: 'safety-number', name: 'Safety number' }, { id: 'recovery', name: 'Recover keys' }]}>
    {readError ? <Notice tone="bad">{readError} <Button tone="quiet" onClick={() => void refresh()}>Retry</Button></Notice> : null}
    {actionError ? <Notice tone="bad">{actionError}</Notice> : null}
    {status ? <p className="tb-muted" role="status">{status}</p> : null}
    <SettingsPanel id="browser" title="This browser">
      {!snapshot ? <p role="status">{readError ? 'Device details unavailable.' : 'Reading this device…'}</p>
        : snapshot.local ? <div className="tb-stack">
          <strong>{snapshot.local.label}</strong><code className="tb-key-value">{fingerprint(snapshot.local.fingerprint)}</code>
          <p className="tb-muted">The private keys stay in this browser. Backups are sealed before they leave it.</p>
          <div className="tb-form-actions">
            <Button tone="quiet" disabled={busy} onClick={() => void act(async () => setSecret(await keys.reveal(viewerId)))}>Show recovery key</Button>
            <Button disabled={busy} onClick={() => void act(() => keys.backup(viewerId), 'Encrypted key backup saved.', true)}>Back up keys</Button>
          </div>
        </div> : <div className="tb-stack">
          <p className="tb-muted">This browser doesn’t have a registered encryption device.</p>
          <Button disabled={busy} onClick={() => void act(() => keys.register(viewerId), 'This browser is registered.', true)}>Register this browser</Button>
        </div>}
    </SettingsPanel>
    <SettingsPanel id="devices" title="Registered devices">
      {snapshot?.devices.length ? <ul className="tb-list">
        {snapshot.devices.map(device => <li className="tb-list-row tb-group-member-row" key={device.id}>
          <div className="tb-list-main"><strong>{device.label}{device.id === snapshot.local?.id ? ' · This browser' : ''}</strong>
            <code className="tb-key-value">{fingerprint(device.keyFingerprint)}</code>
            <span className="tb-list-sub">{device.revoked ? 'Revoked' : device.recoveryEnabled ? 'Recovery available' : 'Registered'}</span>
          </div>
          {!device.revoked && device.id !== snapshot.local?.id ? <Button tone="danger" disabled={busy}
            aria-label={'Revoke ' + device.label} onClick={() => setRevoke(device)}>Revoke</Button> : null}
        </li>)}
      </ul> : <p className="tb-muted">{snapshot ? 'No devices registered.' : 'The list is not available yet.'}</p>}
    </SettingsPanel>
    <SettingsPanel id="safety-number" title="Safety number">
      <form className="tb-stack" onSubmit={event => { event.preventDefault(); void compare(); }}>
        <label className="ui-field">Other person’s user ID
          <input className="ui-input" value={peer} disabled={busy} onChange={event => { setPeer(event.currentTarget.value); setNumber(null); }} />
        </label>
        <Button type="submit" disabled={busy || !peer.trim()}>Show safety number</Button>
        {number ? <>
          <code className="tb-key-value">{number.display}</code>
          {number.compared && number.compared !== number.digits ? <Notice tone="bad">The safety number changed. Compare it with the other person again before trusting it.</Notice> : null}
          {number.compared === number.digits ? <p className="tb-muted">Compared on this browser.</p> : <Button tone="quiet" type="button" disabled={busy} onClick={() => {
            try {
              localStorage.setItem(number.key, number.digits);
              setNumber({ ...number, compared: number.digits });
            } catch { setActionError('This browser could not save the comparison.'); }
          }}>Mark as compared</Button>}
        </> : null}
      </form>
    </SettingsPanel>
    <SettingsPanel id="recovery" title="Recover keys">
      {snapshot?.local ? <p className="tb-muted">Use a browser with no registered device, so you don’t replace the keys stored here.</p>
        : <form className="tb-stack" onSubmit={event => {
          event.preventDefault();
          const field = recoveryField.current;
          if (!field || !field.value.trim()) return;
          const secret = field.value.trim();
          field.value = '';
          void act(() => keys.recover(viewerId, secret), 'Recovered as a new device. Revoke the lost device separately.', true);
        }}>
          <p className="tb-muted">Recovery creates a new device. It doesn’t automatically revoke the lost one.</p>
          <label className="ui-field">Recovery key
            <input ref={recoveryField} className="ui-input" type="password" autoComplete="off" disabled={busy || !snapshot} required />
          </label>
          <Button type="submit" disabled={busy || !snapshot}>Recover this browser</Button>
        </form>}
    </SettingsPanel>
    {secret ? <Dialog open title="Your recovery key" onClose={closeSecret} description="Anyone with this key and your sealed backup can recover it. Keep it private.">
      <div className="tb-stack"><code className="tb-key-value">{secret}</code>
        <Button tone="quiet" disabled={busy} onClick={() => void act(async () => {
          if (!navigator.clipboard) throw new Error('Clipboard access is unavailable.');
          await navigator.clipboard.writeText(secret);
        }, 'Recovery key copied.')}>Copy recovery key</Button>
      </div>
    </Dialog> : null}
    {revoke ? <Dialog open title={'Revoke ' + revoke.label + '?'} onClose={() => { if (!busy) setRevoke(null); }}
      description="It will stop receiving new encrypted keys. This doesn’t erase any messages already saved on that device."
      actions={<><Button tone="quiet" disabled={busy} onClick={() => setRevoke(null)}>Cancel</Button>
        <Button tone="danger" disabled={busy} onClick={() => void act(async () => {
          await keys.revoke(viewerId, revoke.id);
          setRevoke(null);
        }, 'Device revoked.', true)}>Revoke device</Button></>}>
      {actionError ? <Notice tone="bad">{actionError}</Notice> : null}
    </Dialog> : null}
  </SettingsPage>;
}
