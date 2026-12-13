import { AdvancedSettings, SettingsPanel, SettingsPage } from '../features/settings/SettingsSurface';
import { useCallback, useEffect, useRef, useState } from 'react';
import { backendUrl } from '../platform/config';
import { encryptionSettings as keys, type EncryptionDevice } from '../platform/legacy';
import { session } from '../platform/session';
import { useStore } from '../platform/useStore';
import { Dialog } from '../ui/overlays';
import { Button, Notice } from '../ui/primitives';
import './encryption-settings.css';

type Snapshot = Awaited<ReturnType<typeof keys.inspect>>;
const reason = (error: unknown) => error instanceof Error ? error.message : 'The encryption request could not be completed.';
function recoveryError(error: unknown) {
  if (error instanceof DOMException && (error.name === 'OperationError' || error.name === 'DataError')) {
    return 'This recovery key did not open the saved backup. Use the key from the browser that made the latest backup.';
  }
  return reason(error);
}
const fingerprint = (value?: string) => value?.match(/.{1,8}/g)?.join(' ').toUpperCase() || 'Unavailable';

export function EncryptionSettings() {
  const account = useStore(session).user;
  return account ? <DeviceSettings key={account.id} viewerId={account.id} /> : null;
}

type Action = 'register' | 'backup' | 'reveal' | 'copy' | 'compare' | 'recover' | 'revoke';
type Feedback = { action: Action; error?: string; text?: string };
type SafetyNumber = { peer: string; key: string; display: string; digits: string; compared: string | null };

const pendingText: Record<Action, string> = {
  register: 'Registering this browser…', backup: 'Saving encrypted backup…', reveal: 'Opening recovery key…',
  copy: 'Copying recovery key…', compare: 'Getting safety number…', recover: 'Recovering this browser…',
  revoke: 'Revoking device…',
};

function DeviceSettings({ viewerId }: { viewerId: string }) {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [reading, setReading] = useState(true);
  const [readError, setReadError] = useState('');
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [operation, setOperation] = useState<Action>();
  const inFlight = useRef(false);
  const [keyDialog, setKeyDialog] = useState(false);
  const [secret, setSecret] = useState('');
  const [confirmBackup, setConfirmBackup] = useState(false);
  const [revoke, setRevoke] = useState<EncryptionDevice | null>(null);
  const [peer, setPeer] = useState('');
  const [number, setNumber] = useState<SafetyNumber | null>(null);
  const [matched, setMatched] = useState(false);
  const recoveryField = useRef<HTMLInputElement>(null);
  const fetchVersion = useRef(0);

  const refresh = useCallback(async () => {
    const version = ++fetchVersion.current;
    setReadError('');
    setReading(true);
    try {
      const current = await keys.inspect(viewerId);
      if (fetchVersion.current === version) setSnapshot(current);
    } catch (error) {
      if (fetchVersion.current === version) setReadError(reason(error));
    } finally {
      if (fetchVersion.current === version) setReading(false);
    }
  }, [viewerId]);
  useEffect(() => {
    void refresh();
    return () => { fetchVersion.current++; };
  }, [refresh]);

  const busy = operation !== undefined;
  const snapshotReady = Boolean(snapshot && !readError && !reading);
  async function act(action: Action, work: () => Promise<void>, success?: string, reload = false) {
    if (inFlight.current) return;
    inFlight.current = true;
    setOperation(action);
    setFeedback(null);
    try {
      await work();
      if (reload) await refresh();
      if (success) setFeedback({ action, text: success });
    } catch (error) {
      setFeedback({ action, error: action === 'recover' ? recoveryError(error) : reason(error) });
    } finally {
      inFlight.current = false;
      setOperation(undefined);
    }
  }
  function feedbackFor(...actions: Action[]) {
    if (operation && actions.includes(operation)) return <p role="status">{pendingText[operation]}</p>;
    if (!feedback || !actions.includes(feedback.action)) return null;
    return feedback.error ? <Notice tone="bad">{feedback.error}</Notice>
      : feedback.text ? <p className="tb-muted" role="status">{feedback.text}</p> : null;
  }

  function closeKey() {
    if (inFlight.current) return;
    setSecret('');
    setKeyDialog(false);
    if (feedback?.action === 'reveal' || feedback?.action === 'copy') setFeedback(null);
  }

  async function compare() {
    const target = peer.trim();
    if (!target || target === viewerId) {
      setFeedback({ action: 'compare', error: 'Enter the other person’s user ID, not your own.' });
      return;
    }
    setNumber(null);
    setMatched(false);
    await act('compare', async () => {
      const result = await keys.safety(viewerId, target);
      const key = 'trycord.appearance.e2ee-verified:' + JSON.stringify([backendUrl(), viewerId, target]);
      let compared: string | null = null;
      try { compared = localStorage.getItem(key); } catch { /* comparison still works without storing a note */ }
      setNumber({ ...result, peer: target, key, compared });
    });
  }

  return <SettingsPage title="Encryption" summary="Manage encryption devices, verify a contact’s keys and recover this browser from an encrypted backup." links={[{ id: 'browser', name: 'This browser' }, { id: 'devices', name: 'Devices' }, { id: 'safety-number', name: 'Verify a contact' }, { id: 'recovery', name: 'Recover keys' }]}>
    {readError ? <Notice tone="bad">Could not read your encryption devices. {readError} <Button tone="quiet" disabled={busy || reading} onClick={() => void refresh()}>Retry device check</Button></Notice> : null}
    <SettingsPanel id="browser" title="This browser" description="Encryption devices are separate from sign-in sessions. Your private encryption keys stay in this browser.">
      {reading && !snapshot ? <p role="status">Reading encryption devices…</p>
        : !snapshot ? <p>Device details are unavailable.</p>
        : snapshot.local ? <div className="tb-stack">
          <div className="tc-encryption-value"><strong>{snapshot.local.label}</strong>
            <code className="tb-key-value" aria-label="This browser’s device fingerprint">{fingerprint(snapshot.local.fingerprint)}</code>
          </div>
          <p>Save an encrypted backup and keep its recovery key somewhere private and separate from this browser. The instance cannot open the backup for you.</p>
          <div className="tb-form-actions">
            <Button tone="quiet" disabled={busy || !snapshotReady} onClick={() => {
              setFeedback(null); setSecret(''); setKeyDialog(true);
            }}>Show recovery key</Button>
            <Button disabled={busy || !snapshotReady} onClick={() => { setFeedback(null); setConfirmBackup(true); }}>Back up keys</Button>
          </div>
          {!confirmBackup ? feedbackFor('backup') : null}
        </div> : <div className="tb-stack">
          <p>This browser has no registered encryption device. Register a new device, or use <strong>Recover keys</strong> below if you already have a backup and its recovery key.</p>
          <div className="tb-form-actions"><Button disabled={busy || !snapshotReady} onClick={() =>
            void act('register', () => keys.register(viewerId), 'This browser is registered.', true)}>Register this browser</Button></div>
        </div>}
      {feedbackFor('register')}
    </SettingsPanel>
    <AdvancedSettings title="Devices, verification and key recovery">
    <SettingsPanel id="devices" title="Registered encryption devices" description="Use a device fingerprint to tell registered devices apart. If you lose a device, revoke it here; removing a sign-in session is a separate action.">
      {snapshot?.devices.length ? <ul className="tb-list">
        {snapshot.devices.map(device => <li className="tb-list-row tb-group-member-row" key={device.id}>
          <div className="tb-list-main"><strong>{device.label}{device.id === snapshot.local?.id ? ' · This browser' : ''}</strong>
            <code className="tb-key-value">{fingerprint(device.keyFingerprint)}</code>
            <span className="tb-list-sub">{device.revoked ? 'Revoked' : 'Registered'}</span>
          </div>
          {!device.revoked && device.id !== snapshot.local?.id ? <Button tone="danger" disabled={busy || !snapshotReady}
            aria-label={'Revoke ' + device.label} onClick={() => { setFeedback(null); setRevoke(device); }}>Revoke</Button> : null}
        </li>)}
      </ul> : <p className="tb-muted">{snapshot ? 'No encryption devices are registered.' : 'Device list is unavailable until the device check finishes.'}</p>}
      {!revoke ? feedbackFor('revoke') : null}
    </SettingsPanel>
    <SettingsPanel id="safety-number" title="Compare a safety number" description="Compare your encryption keys with another person using a channel you already trust.">
      <ol className="tc-encryption-steps">
        <li>Make sure both accounts have a registered encryption device. Enter the other person’s user ID, and ask them to enter yours.</li>
        <li>Read the full number aloud in person or on a trusted call. Don’t use the Trycord conversation you are trying to verify.</li>
        <li>Save a note only if all digits match. It is stored in this browser only, not sent to the other person or synced to other devices.</li>
      </ol>
      <form className="tb-stack" onSubmit={event => { event.preventDefault(); void compare(); }}>
        <label className="ui-field">Other person’s user ID
          <input className="ui-input" value={peer} disabled={busy || !snapshotReady} autoComplete="off" autoCapitalize="off" spellCheck={false}
            onChange={event => { setPeer(event.currentTarget.value); setNumber(null); setMatched(false); if (feedback?.action === 'compare') setFeedback(null); }} />
        </label>
        <div className="tb-form-actions"><Button type="submit" disabled={busy || !snapshotReady || !peer.trim()}>Show safety number</Button></div>
        {feedbackFor('compare')}
        {number ? <div className="tc-encryption-value tb-stack">
          <strong>Safety number for {number.peer}</strong>
          <code className="tc-encryption-safety-number" aria-label="Safety number">{number.display}</code>
          {number.compared && number.compared !== number.digits ? <Notice tone="bad">This differs from the number you saved here. Compare it again before trusting the new number.</Notice> : null}
          {number.compared === number.digits ? <p className="tb-muted" role="status">Compared and saved on this browser only.</p> : <>
            <label className="tc-encryption-check">
              <input type="checkbox" checked={matched} disabled={busy} onChange={event => setMatched(event.currentTarget.checked)} />
              <span>We compared every digit through a trusted channel, and they matched.</span>
            </label>
            <div className="tb-form-actions"><Button tone="quiet" type="button" disabled={busy || !matched} onClick={() => {
              try {
                localStorage.setItem(number.key, number.digits);
                setNumber({ ...number, compared: number.digits });
                setFeedback(null);
              } catch { setFeedback({ action: 'compare', error: 'This browser could not save the comparison.' }); }
            }}>Save comparison on this browser</Button></div>
          </>}
        </div> : null}
      </form>
    </SettingsPanel>
    <SettingsPanel id="recovery" title="Recover keys" description="You need the existing recovery key that matches the latest encrypted backup on this instance. This is not your account password or a two-step sign-in code.">
      {snapshot?.local ? <p>Use a different browser or browser profile with no registered encryption device. Recovery won’t replace the keys stored in this browser.</p>
        : !snapshotReady ? <p role="status">Complete the device check before recovering this browser.</p>
        : <form className="tb-stack" onSubmit={event => {
          event.preventDefault();
          const field = recoveryField.current;
          if (!field || !field.value.trim() || inFlight.current) return;
          const previousKey = field.value.trim();
          field.value = '';
          void act('recover', () => keys.recover(viewerId, previousKey), 'This browser was recovered as a new device. Revoke the lost device separately.', true);
        }}>
          <p>If there is no backup, the matching key is lost, or the device used to create the backup has already been revoked, this recovery cannot complete. Recovery registers a new device; it doesn’t automatically revoke the old one.</p>
          <label className="ui-field">Recovery key
            <input ref={recoveryField} className="ui-input" type="password" autoComplete="off" autoCapitalize="off"
              spellCheck={false} disabled={busy} maxLength={256} required />
          </label>
          <div className="tb-form-actions"><Button type="submit" disabled={busy}>Recover this browser</Button></div>
        </form>}
      {feedbackFor('recover')}
    </SettingsPanel>
    </AdvancedSettings>
    {keyDialog ? <Dialog open title="Your recovery key" onClose={closeKey} description="Only reveal this key in private. Anyone with the key and your encrypted backup can open that backup. Do not send it to support or share it in chat.">
      <div className="tb-stack">
        {secret ? <code className="tb-key-value tc-encryption-secret">{secret}</code> : <p>The key is hidden.</p>}
        {feedbackFor('reveal', 'copy')}
        <div className="tb-form-actions">
          {secret ? <Button tone="quiet" disabled={busy} onClick={() => void act('copy', async () => {
            if (!navigator.clipboard) throw new Error('Clipboard access is unavailable.');
            await navigator.clipboard.writeText(secret);
          }, 'Recovery key copied.')}>Copy recovery key</Button>
            : <Button disabled={busy} onClick={() => void act('reveal', async () => setSecret(await keys.reveal(viewerId)))}>Reveal recovery key</Button>}
          <Button tone="quiet" disabled={busy} onClick={closeKey}>{secret ? 'Hide and close' : 'Close'}</Button>
        </div>
      </div>
    </Dialog> : null}
    {confirmBackup ? <Dialog open title="Save an encrypted backup?" onClose={() => { if (!inFlight.current) setConfirmBackup(false); }}
      description="This instance stores one backup for this account. Saving a backup from this browser replaces any existing backup, and the recovery key from this browser is the one you’ll need."
      actions={<><Button tone="quiet" disabled={busy} onClick={() => setConfirmBackup(false)}>Cancel</Button>
        <Button disabled={busy} onClick={() => void act('backup', async () => {
          await keys.backup(viewerId);
          setConfirmBackup(false);
        }, 'Encrypted key backup saved.', true)}>Save encrypted backup</Button></>}>
      {feedbackFor('backup')}
    </Dialog> : null}
    {revoke ? <Dialog open title={'Revoke ' + revoke.label + '?'} onClose={() => { if (!inFlight.current) setRevoke(null); }}
      description="It will stop receiving new encrypted keys. This doesn’t erase any messages already saved on that device. A backup from this device can no longer be used to recover a new device."
      actions={<><Button tone="quiet" disabled={busy} onClick={() => setRevoke(null)}>Cancel</Button>
        <Button tone="danger" disabled={busy} onClick={() => void act('revoke', async () => {
          await keys.revoke(viewerId, revoke.id);
          setRevoke(null);
        }, 'Encryption device revoked.', true)}>Revoke device</Button></>}>
      {feedbackFor('revoke')}
    </Dialog> : null}
  </SettingsPage>;
}
