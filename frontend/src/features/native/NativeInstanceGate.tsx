import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { readStored, setApiUrl } from '../../platform/config';
import { Button, Notice, TextField } from '../../ui/primitives';
import { Icon } from '../../ui/Icon';
import { AuthFrame } from '../../screens/AuthFrame';
import { instancePickerRequested, nativeInvoke, verifyNativeWebAccess } from './instanceBridge';

type Identity = { name: string; instanceId: string; apiVersion?: number };

export function NativeInstanceGate({ children }: { children: ReactNode }) {
  const [initial, setInitial] = useState<{ selected: string | null; official: string | null } | null>(null);
  const [ready, setReady] = useState(false);
  const [address, setAddress] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);

  useEffect(() => {
    let live = true;
    void Promise.all([
      nativeInvoke<string | null>('native_selected_instance'),
      nativeInvoke<string>('native_official_instance'),
    ]).then(([selected, official]) => {
      if (!live) return;
      setInitial({ selected, official });
      setAddress(selected && selected !== official ? selected : '');
      if (selected && !instancePickerRequested()) {
        setApiUrl(selected);
        if (readStored() === selected) setReady(true);
        else setError('This device would not apply the saved instance.');
      }
    }).catch(() => {
      if (live) { setInitial({ selected: null, official: null }); setError('The app could not read its instance settings.'); }
    });
    return () => { live = false; };
  }, []);

  async function connect(value: string) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError('');
    try {
      const target = await nativeInvoke<string>('native_validate_instance', { address: value });
      const info = await nativeInvoke<Identity>('native_probe_instance', { address: target });
      await verifyNativeWebAccess(target, info.instanceId);
      const old = readStored();
      setApiUrl(target);
      if (readStored() !== target) throw new Error('The app could not apply this instance on this device.');
      try {
        await nativeInvoke<string>('native_save_instance', { address: target });
      } catch (failure) {
        setApiUrl(old);
        throw failure;
      }
      if (instancePickerRequested()) {
        history.replaceState(null, '', location.pathname + location.search);
      }
      setReady(true);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure || 'Could not connect to that instance.'));
    } finally { inFlight.current = false; setBusy(false); }
  }

  if (ready) return children;
  if (!initial) return <p className="tb-boot" role="status">Opening instance settings…</p>;
  const submit = (event: FormEvent) => { event.preventDefault(); void connect(address); };
  return <AuthFrame title="Choose your instance" summary="Each Trycord instance has its own accounts, communities, and data.">
    <div className="tc-auth-form">
      {initial.official ? <Button tone="quiet" className="tc-auth-submit" onClick={() => void connect(initial.official!)} disabled={busy}>
        <Icon name="globe" size={17} /> Trycord Official
      </Button> : null}
      <form className="tc-auth-form" onSubmit={submit}>
        <TextField label="Self-hosted server address" value={address} onChange={(event) => setAddress(event.target.value)}
          type="url" inputMode="url" maxLength={512} placeholder="https://chat.example.com" autoCapitalize="none" spellCheck={false} required disabled={busy} />
        <Button type="submit" className="tc-auth-submit" disabled={busy || !address.trim()}>
          {busy ? 'Checking the server…' : 'Connect to this instance'}
        </Button>
      </form>
      {error ? <Notice tone="bad">{error}</Notice> : null}
      {initial.selected ? <Button tone="quiet" disabled={busy} onClick={() => {
        setApiUrl(initial.selected);
        if (readStored() !== initial.selected) { setError('The app could not apply the saved instance.'); return; }
        if (instancePickerRequested()) history.replaceState(null, '', location.pathname + location.search);
        setReady(true);
      }}>Keep the current instance</Button> : null}
    </div>
  </AuthFrame>;
}
