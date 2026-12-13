import { AdvancedSettings, SettingsPanel, SettingsPage } from '../features/settings/SettingsSurface';
// Password changes revoke other sessions through the server.

import { useEffect, useState } from 'react';
import { useResource } from '../features/account-surfaces/shared';

import { Api, type SessionRow } from '../platform/api';
import { navigate } from '../platform/router';
import { applyToken, clearLocalSession } from '../platform/session';
import { Dialog } from '../ui/overlays';
import { TwoStepSettings } from './TwoStepSettings';
import { Button, Notice, TextField } from '../ui/primitives';

function message(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Try again.';
}

function when(stamp?: string): string {
  if (!stamp) return '';
  const date = new Date(stamp);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleString();
}

function SessionsCard() {
  const [rows, setRows] = useState<SessionRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [confirmAll, setConfirmAll] = useState(false);

  async function load(): Promise<void> {
    setError(null);
    try {
      const answer = await Api.sessions();
      setRows(Array.isArray(answer) ? answer : (answer?.sessions || []));
    } catch (e) {
      setError(message(e));
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function act(key: string, work: () => Promise<unknown>, done?: string): Promise<void> {
    if (busy) return;
    setBusy(key);
    setError(null);
    setNote(null);
    try {
      await work();
      if (done) setNote(done);
      await load();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(null);
    }
  }

  async function endOthers(): Promise<void> {
    if (busy) return;
    setBusy('others');
    setError(null);
    setNote(null);
    try {
      const answer = await Api.revokeOtherSessions();
      // The server returns the replacement token for this device; the client
      // applies it so this session survives what it just did.
      if (answer?.token) applyToken(answer.token);
      setNote('Every other session is ended.');
      await load();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(null);
    }
  }

  async function endAll(): Promise<void> {
    if (busy) return;
    setBusy('all');
    setError(null);
    try {
      await Api.revokeAllSessions();
      clearLocalSession();
      navigate('/login', { replace: true });
    } catch (e) {
      setError(message(e));
      setConfirmAll(false);
      setBusy(null);
    }
  }

  return (
    <SettingsPanel id="sessions" title="Signed-in devices">
      {error ? <Notice tone="bad">{error}</Notice> : null}
      {note ? <Notice tone="good">{note}</Notice> : null}
      {rows === null ? (
        error ? <Button tone="quiet" onClick={() => void load()}>Try again</Button>
          : <p className="tb-muted" role="status">Reading your sessions…</p>
      ) : rows.length === 0 ? (
        <p className="tb-muted">No sessions were listed.</p>
      ) : (
        <ul className="tb-list">
          {rows.map((row, index) => (
            <li key={row.jti || index} className="tb-list-row">
              <span className="tb-list-main">
                <span className="tb-list-title">
                  {row.label || row.userAgent || 'A device'}
                  {row.current ? ' · this device' : ''}
                </span>
                {row.createdAt ? <span className="tb-list-sub">since {when(row.createdAt)}</span> : null}
              </span>
              {row.jti && !row.current ? (
                <Button
                  tone="quiet"
                  disabled={!!busy}
                  aria-label={'End session: ' + (row.label || row.userAgent || 'A device')}
                  onClick={() => void act(row.jti as string,
                    () => Api.revokeSession(row.jti as string),
                    'That session is ended.')}
                >
                  {busy === row.jti ? 'Ending…' : 'End'}
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      <div className="tb-form-actions">
        <Button tone="quiet" disabled={!!busy} onClick={() => void endOthers()}>
          {busy === 'others' ? 'Ending…' : 'Sign out other sessions'}
        </Button>
        <Button tone="danger" disabled={!!busy} onClick={() => { setError(null); setConfirmAll(true); }}>
          {busy === 'all' ? 'Ending…' : 'Sign out everywhere'}
        </Button>
      </div>
      <Dialog open={confirmAll} title="Sign out everywhere?"
        description="This ends every session for this account, including this device."
        onClose={() => { if (!busy) setConfirmAll(false); }}
        actions={<>
          <Button tone="quiet" disabled={!!busy} onClick={() => setConfirmAll(false)}>Cancel</Button>
          <Button tone="danger" disabled={!!busy} onClick={() => void endAll()}>
            {busy === 'all' ? 'Signing out…' : 'Sign out everywhere'}
          </Button>
        </>} />
    </SettingsPanel>
  );
}

function PasswordCard({ onChanged }: { onChanged: () => void }) {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  async function save(): Promise<void> {
    if (busy || !current || !next || !confirmation) return;
    if (next !== confirmation) { setNote(null); setError('The new passwords do not match.'); return; }
    setBusy(true);
    setError(null);
    setNote(null);
    try {
      const answer = await Api.changePassword({ currentPassword: current, newPassword: next });
      // A successful change retires even the token making this request.
      const replacement = typeof answer?.token === 'string' && answer.token ? answer.token : null;
      if (replacement) applyToken(replacement);
      onChanged();
      setCurrent('');
      setNext('');
      setConfirmation('');
      setNote(replacement ? 'Password changed. Your current session is still signed in.'
        : 'Password changed. If this instance ended your session, sign in again.');
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <SettingsPanel id="password" title="Password">
      {error ? <Notice tone="bad">{error}</Notice> : null}
      {note ? <Notice tone="good">{note}</Notice> : null}
      <form className="tb-form" onSubmit={(event) => { event.preventDefault(); void save(); }}>
        <TextField
          label="Current password"
          type="password"
          autoComplete="current-password"
          value={current}
          onChange={(event) => setCurrent(event.target.value)}
          required
        />
        <TextField
          label="New password"
          type="password"
          autoComplete="new-password"
          value={next}
          onChange={(event) => setNext(event.target.value)}
          required
        />
        <TextField label="Confirm new password" type="password" autoComplete="new-password"
          value={confirmation} onChange={(event) => setConfirmation(event.target.value)} required />
        <div className="tb-form-actions">
          <Button type="submit" disabled={busy || !current || !next || !confirmation}>
            {busy ? 'Changing…' : 'Change the password'}
          </Button>
        </div>
      </form>
    </SettingsPanel>
  );
}

function RecoveryEmailCard() {
  const account = useResource(Api.recoveryEmailAccount);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  async function submit() {
    if (busy || !email.trim() || !password) return;
    setError(null);
    setSent(false);
    setBusy(true);
    try {
      const result = await Api.changeRecoveryEmail({ newEmail: email.trim(), currentPassword: password });
      if (!result.ok) throw new Error('The instance did not confirm the request. Try again.');
      setSent(true);
      setEmail('');
    } catch (failure) {
      setError(message(failure));
    } finally {
      setPassword('');
      setBusy(false);
    }
  }

  return <SettingsPanel id="recovery-email" title="Recovery email"
    description="Use a verified address to reset your password. This address is not shown on your profile.">
    {account.pending ? <p role="status">Reading recovery email…</p> : null}
    {account.error ? <Notice tone="bad">{message(account.error)}</Notice> : null}
    {account.value ? <dl className="tb-stack">
      <div><dt className="tb-muted">Current recovery email</dt>
        <dd style={{ marginInlineStart: 0 }}>{account.value.email || (account.value.email === null ? 'Not set' : 'Not reported by this instance')}
          {account.value.email ? <span className="tb-muted"> · {account.value.emailVerified ? 'Verified' : 'Not verified'}</span> : null}</dd>
      </div>
    </dl> : null}
    {error ? <Notice tone="bad">{error}</Notice> : null}
    {sent ? <Notice tone="good">Check the requested inbox for a verification link. Your recovery email stays the same until you open it.</Notice> : null}
    <form className="tb-form" onSubmit={(event) => { event.preventDefault(); void submit(); }}>
      <TextField id="recovery-email-address" label="New recovery email" type="email" autoComplete="email" maxLength={254}
        hint="To verify an existing unverified address, enter that address again." value={email} required
        onChange={event => setEmail(event.currentTarget.value)} />
      <TextField id="recovery-email-password" label="Current password" type="password" autoComplete="current-password"
        value={password} required onChange={event => setPassword(event.currentTarget.value)} />
      <div className="tb-form-actions">
        <Button type="submit" disabled={busy || !email.trim() || !password}>
          {busy ? 'Requesting…' : 'Send verification link'}
        </Button>
        <Button tone="quiet" disabled={account.pending} onClick={() => { setSent(false); account.reload(); }}>Refresh address</Button>
      </div>
    </form>
  </SettingsPanel>;
}

export function SecuritySettings() {
  const [sessionRevision, setSessionRevision] = useState(0);
  return (
    <SettingsPage title="Security" summary="Protect your sign-in and manage the devices that can access your account." links={[{ id: 'recovery-email', name: 'Recovery email' }, { id: 'two-step', name: 'Two-step sign-in' }, { id: 'sessions', name: 'Signed-in devices' }, { id: 'password', name: 'Password' }]}>
      <RecoveryEmailCard />
      <TwoStepSettings />
      <AdvancedSettings title="Password and signed-in devices">
        <PasswordCard onChanged={() => setSessionRevision(value => value + 1)} />
        <SessionsCard key={sessionRevision} />
      </AdvancedSettings>
    </SettingsPage>
  );
}
