import { Link } from '../ui/Link';
// The sign-in screen, rebuilt from zero on the real contract.
//
// POST /api/auth/login answers either a session ({ token, user }) or a second
// factor challenge ({ mfaRequired, challengeToken, expiresInSeconds });
// POST /api/auth/2fa/verify turns the challenge plus a code into the session.
// The rebuild never mints a session itself - it stores what the server issued.

import { useState, type FormEvent } from 'react';

import { Api, ApiError, type MfaChallenge, type SessionAnswer } from '../platform/api';
import { currentPath, navigate } from '../platform/router';
import { signIn } from '../platform/session';
import { Button, Notice, TextField } from '../ui/primitives';
import mark from '../../assets/trycord-assets/app/favicon.svg';

function describeError(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.code === 'ACCOUNT_ENFORCED') {
      const details = (error.details || {}) as { type?: string; until?: string; actionId?: string };
      const parts = [error.message];
      if (details.type) parts.push('Action: ' + details.type + '.');
      if (details.until) parts.push('Until ' + new Date(details.until).toLocaleString() + '.');
      if (details.actionId) parts.push('You can appeal it with action id ' + details.actionId + '.');
      return parts.join(' ');
    }
    if (error.code === 'ACCOUNT_LOCKED') {
      const seconds = Number((error.details as { retryAfterSeconds?: number } | null)?.retryAfterSeconds || 0);
      if (seconds > 0) {
        const minutes = Math.ceil(seconds / 60);
        return error.message + ' Try again in ' + minutes + (minutes === 1 ? ' minute.' : ' minutes.');
      }
    }
    return error.message;
  }
  return error instanceof Error ? error.message : 'Something went wrong. Try again.';
}

export function SignIn() {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [challenge, setChallenge] = useState<MfaChallenge | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function finish(answer: SessionAnswer): void {
    signIn(answer);
    const current = currentPath();
    // Known in-app routes can continue after the gate. Never take a raw
    // redirect target from the query string or send a session in the URL.
    const resume = /^\/invite\/[A-Za-z0-9-]{3,24}$/.test(current)
      || /^\/developer(?:\/(?:keys|applications|webhooks))?$/.test(current);
    navigate(resume ? current : '/', { replace: true });
  }

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const answer = await Api.login({ username: username.trim(), password });
      if ('mfaRequired' in answer) setChallenge(answer);
      else finish(answer);
    } catch (e) {
      setError(describeError(e));
    } finally {
      setBusy(false);
    }
  }

  async function verify(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (busy || !challenge) return;
    setBusy(true);
    setError(null);
    try {
      finish(await Api.verifySecondFactor({ challengeToken: challenge.challengeToken, code: code.trim() }));
    } catch (e) {
      setError(describeError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="tb-signin">
      <header className="tb-signin-head">
        <img className="tb-mark" src={mark} alt="" width="28" height="28" />
        <div>
          <h1 className="tb-title">Trycord</h1>
          <p className="tb-lede">Communities that own their communication, identity and data.</p>
        </div>
      </header>

      {challenge ? (
        <form className="tb-form" onSubmit={(event) => void verify(event)}>
          <p className="tb-muted">
            Two-step sign-in is on for this account. Enter the six digits from your
            authenticator, or a recovery code.
          </p>
          <TextField
            label="Code"
            value={code}
            onChange={(event) => setCode(event.target.value)}
            autoComplete="one-time-code"
            autoFocus
            required
          />
          {error ? <Notice tone="bad">{error}</Notice> : null}
          <div className="tb-form-actions">
            <Button tone="quiet" onClick={() => { setChallenge(null); setCode(''); setError(null); }}>
              Back
            </Button>
            <Button type="submit" disabled={busy || !code.trim()}>
              {busy ? 'Checking…' : 'Finish signing in'}
            </Button>
          </div>
        </form>
      ) : (
        <form className="tb-form" onSubmit={(event) => void submit(event)}>
          <TextField
            label="Username or email"
            value={username}
            onChange={(event) => setUsername(event.target.value)}
            autoComplete="username"
            autoFocus
            required
          />
          <TextField
            label="Password"
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete="current-password"
            required
          />
          {error ? <Notice tone="bad">{error}</Notice> : null}
          <div className="tb-form-actions">
            <Button type="submit" disabled={busy || !username.trim() || !password}>
              {busy ? 'Signing in…' : 'Sign in'}
            </Button>
          </div>
        </form>
      )}
      {!challenge ? <nav className="tp-actions" aria-label="Account help">
        <Link to="/register">Create account</Link>
        <Link to="/forgot">Forgot password?</Link>
        <Link to="/discover">Discover</Link>
        <Link to="/status">Service status</Link>
      </nav> : null}
    </main>
  );
}
