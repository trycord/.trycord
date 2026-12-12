// Security, rebuilt from zero on the real session routes.
//
// The sessions are the server's list, and every button is the route that
// changes it: end one, end the others, end them all. Signing out everywhere
// means the local session ends too, so it leaves for the sign-in screen.
// The password is changed through the route that also ends the other
// sessions - that is the server's contract, not this screen's choice.

import { useEffect, useState } from 'react';

import { Api, type SessionRow } from '../platform/api';
import { navigate } from '../platform/router';
import { applyToken, signOut } from '../platform/session';
import { Button, Card, Notice, TextField } from '../ui/primitives';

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
  const [twoStep, setTwoStep] = useState<boolean | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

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
    Api.twoFactorStatus()
      .then((answer) => setTwoStep(!!answer?.enabled))
      .catch(() => setTwoStep(null));
  }, []);

  async function act(key: string, work: () => Promise<unknown>, done?: string): Promise<void> {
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
    setBusy('all');
    setError(null);
    try {
      await Api.revokeAllSessions();
      await signOut();
      navigate('/login');
    } catch (e) {
      setError(message(e));
      setBusy(null);
    }
  }

  return (
    <Card title="Where you are signed in">
      {error ? <Notice tone="bad">{error}</Notice> : null}
      {note ? <Notice tone="good">{note}</Notice> : null}
      {rows === null ? (
        <p className="tb-muted" role="status">Reading your sessions…</p>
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
                  disabled={busy === row.jti}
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
        <Button tone="quiet" disabled={busy === 'others'} onClick={() => void endOthers()}>
          {busy === 'others' ? 'Ending…' : 'Sign out other sessions'}
        </Button>
        <Button tone="danger" disabled={busy === 'all'} onClick={() => void endAll()}>
          {busy === 'all' ? 'Ending…' : 'Sign out everywhere'}
        </Button>
      </div>
      <p className="tb-muted">
        Two-step sign-in is {twoStep === null ? 'not known right now' : twoStep ? 'on for this account' : 'off for this account'}.
      </p>
    </Card>
  );
}

function PasswordCard() {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  async function save(): Promise<void> {
    setBusy(true);
    setError(null);
    setNote(null);
    try {
      await Api.changePassword({ currentPassword: current, newPassword: next });
      setCurrent('');
      setNext('');
      setNote('The password is changed. Other sessions were ended by the server.');
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card title="The password">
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
        <div className="tb-form-actions">
          <Button type="submit" disabled={busy || !current || !next}>
            {busy ? 'Changing…' : 'Change the password'}
          </Button>
        </div>
      </form>
    </Card>
  );
}

export function SecuritySettings() {
  return (
    <main className="tb-page">
      <header className="tb-page-head">
        <div>
          <p className="tb-kicker">Safety</p>
          <h1 className="tb-title">Security</h1>
          <p className="tb-lede">The sessions reading this account, and the password that opens it.</p>
        </div>
      </header>
      <SessionsCard />
      <PasswordCard />
    </main>
  );
}
