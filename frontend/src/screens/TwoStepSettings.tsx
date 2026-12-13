import { SettingsPanel, SettingsPage } from '../features/settings/SettingsSurface';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Api } from '../platform/api';
import { clearLocalSession, signOut } from '../platform/session';
import { navigate } from '../platform/router';
import { Button, Notice, TextField } from '../ui/primitives';
import { downloadLocalFile } from '../platform/localDownload';
import { consentAuthLink, consentReturn } from './auth-continuation';

type Mode = 'enroll' | 'disable' | 'replace';
const errorMessage = (error: unknown) => error instanceof Error ? error.message : 'Something went wrong. Try again.';

export function TwoStepSettings({ required = false }: { required?: boolean }) {
  const [enabled, setEnabled] = useState<boolean | undefined>(required ? false : undefined);
  const [mode, setMode] = useState<Mode | null>(required ? 'enroll' : null);
  const [password, setPassword] = useState('');
  const [secret, setSecret] = useState('');
  const [code, setCode] = useState('');
  const [codes, setCodes] = useState<string[] | null>(null);
  const [reauth, setReauth] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const enteringCode = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (required) return;
    let alive = true;
    Api.twoFactorStatus().then((result) => {
      if (alive) setEnabled(result.enabled);
    }).catch((failure: unknown) => {
      if (alive) setError(errorMessage(failure));
    });
    return () => { alive = false; };
  }, [required, attempt]);

  useEffect(() => { if (secret) enteringCode.current?.querySelector('input')?.focus(); }, [secret]);

  function reset(next: Mode | null = null) {
    setMode(next); setPassword(''); setSecret(''); setCode(''); setError('');
  }

  function signInAgain() { return consentAuthLink('/login', required ? consentReturn() : null); }
  async function finishSession() {
    const destination = signInAgain();
    await signOut();
    navigate(destination);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !mode || !password) return;
    setBusy(true);
    setError('');
    try {
      if (mode === 'enroll' && !secret) {
        // Do not call setup against an already-enabled account: the existing
        // setup handler replaces the stored credential rather than versioning it.
        const current = await Api.twoFactorStatus();
        if (current.enabled) {
          setEnabled(true); reset(); setError('Two-step sign-in is already on. Sign in again to continue.');
          return;
        }
        const requested = await Api.twoFactorSetup(password);
        setSecret(requested.secret);
        setPassword('');
        return;
      }
      if (mode === 'disable') {
        await Api.twoFactorDisable(password, code.trim());
        reset();
        clearLocalSession();
        navigate('/login');
        return;
      }
      const result = mode === 'enroll'
        ? await Api.twoFactorEnable(password, code.trim())
        : await Api.twoFactorRecoveryCodes(password);
      setEnabled(true);
      setReauth(mode === 'enroll');
      setCodes(result.recoveryCodes);
      reset();
    } catch (failure) {
      setError(errorMessage(failure));
    } finally { setBusy(false); }
  }

  return (
    <SettingsPanel id="two-step" title="Two-step sign-in">
      {codes ? <div className="tb-form">
        <Notice tone="good">{reauth ? 'Two-step sign-in is on.' : 'The old recovery codes were replaced.'}</Notice>
        <p>Save these one-time codes somewhere safe. They cannot be shown again.</p>
        <ul className="tb-list" aria-label="Recovery codes">
          {codes.map((value) => <li key={value}><code>{value}</code></li>)}
        </ul>
        <div className="tb-form-actions">
          <Button tone="quiet" onClick={() => downloadLocalFile(codes.join('\n') + '\n', 'trycord-recovery-codes.txt', 'text/plain')}>
            Download recovery codes
          </Button>
          <Button onClick={() => {
            setCodes(null);
            if (reauth) { const destination = signInAgain(); clearLocalSession(); navigate(destination); }
          }}>
            {reauth ? 'I saved the codes. Sign in again' : 'Done'}
          </Button>
        </div>
      </div> : <>
        {error ? <Notice tone="bad">{error}</Notice> : null}
        {enabled === undefined ? error
          ? <Button tone="quiet" onClick={() => { setError(''); setAttempt((value) => value + 1); }}>Retry status</Button>
          : <p className="tb-muted" role="status">Reading your two-step status…</p>
          : <p className="tb-muted">{required
            ? 'This instance requires an authenticator before you can enter your workspace.'
            : enabled ? 'Two-step sign-in is on for this account.' : 'Two-step sign-in is off for this account.'}</p>}
        {mode ? <form className="tb-form" onSubmit={(event) => void submit(event)}>
          {mode === 'replace' ? <p>The existing recovery codes stop working as soon as the new set is issued.</p> : null}
          {mode === 'disable' ? <p>You will need to sign in again. Your password will be the only sign-in factor.</p> : null}
          {mode === 'enroll' && secret ? <div>
            <p>Add this setup key to your authenticator app as a time-based code for this Trycord account.</p>
            <p><code aria-label="Authenticator setup key" style={{ overflowWrap: 'anywhere' }}>{secret}</code></p>
          </div> : null}
          <TextField id="two-step-password" label="Confirm your password" type="password" autoComplete="current-password"
            value={password} onChange={(event) => setPassword(event.target.value)} disabled={busy} required />
          {(mode === 'disable' || secret) ? <div ref={enteringCode}>
            <TextField id="two-step-code" label="Six digits from your authenticator" inputMode="numeric"
              autoComplete="one-time-code" maxLength={6} pattern="[0-9]{6}" value={code}
              onChange={(event) => setCode(event.target.value)} disabled={busy} required />
          </div> : null}
          <div className="tb-form-actions">
            <Button type="submit" tone={mode === 'disable' ? 'danger' : 'primary'}
              disabled={busy || !password || ((mode === 'disable' || !!secret) && !/^\d{6}$/.test(code))}>
              {busy ? 'Working…' : mode === 'disable' ? 'Turn off two-step' : mode === 'replace' ? 'Issue new codes' : secret ? 'Turn on two-step' : 'Get setup key'}
            </Button>
            {!required ? <Button tone="quiet" onClick={() => reset()} disabled={busy}>Cancel</Button> : null}
          </div>
        </form> : enabled !== undefined ? <div className="tb-form-actions">
          {enabled ? <>
            {required ? null : <Button tone="quiet" onClick={() => reset('replace')}>Replace recovery codes</Button>}
            {required ? <Button onClick={() => void finishSession()}>Sign in again</Button>
              : <Button tone="quiet" onClick={() => reset('disable')}>Turn off two-step sign-in</Button>}
          </> : <Button onClick={() => reset('enroll')}>Set up two-step sign-in</Button>}
        </div> : null}
        {required && !codes ? <Button tone="quiet" onClick={() => void finishSession()} disabled={busy}>Back to sign-in</Button> : null}
      </>}
    </SettingsPanel>
  );
}

export function RequiredTwoStepSettings() {
  return <SettingsPage showMode={false} title="Secure your Trycord account" summary="This instance requires two-step sign-in. Connect an authenticator app to continue.">
    <TwoStepSettings required />
  </SettingsPage>;
}
