import { Link } from '../ui/Link';
// The sign-in screen, rebuilt from zero on the real contract.
//
// POST /api/auth/login answers either a session ({ token, user }) or a second
// factor challenge ({ mfaRequired, challengeToken, expiresInSeconds });
// POST /api/auth/2fa/verify turns the challenge plus a code into the session.
// The rebuild never mints a session itself - it stores what the server issued.

import { useState, type FormEvent } from 'react';

import { Api, ApiError, type MfaChallenge, type SessionAnswer } from '../platform/api';
import { backendUrl } from '../platform/config';
import { currentPath, loginReturnPath, navigate } from '../platform/router';
import { signIn } from '../platform/session';
import { Button, Notice, TextField } from '../ui/primitives';
import { requestNativeInstancePicker, runningInNativeShell } from '../features/native/instanceBridge';
import { AuthFrame } from './AuthFrame';
import { AuthChallenge } from './AuthChallenge';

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
  const [challenge, setChallenge] = useState<MfaChallenge | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function finish(answer: SessionAnswer): void {
    signIn(answer);
    const current = currentPath();
    // Old public sign-in links may name an in-app destination, never an origin.
    const requested = current === '/login' ? loginReturnPath(new URLSearchParams(location.search).get('next') || '') : null;
    const resume = /^\/invite\/[A-Za-z0-9-]{3,24}$/.test(current)
      || /^\/developer(?:\/(?:keys|applications|webhooks))?$/.test(current);
    navigate(requested || (resume ? current : '/'), { replace: true });
  }

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const answer = await Api.login({ username: username.trim(), password });
      if ('mfaRequired' in answer) { setPassword(''); setChallenge(answer); }
      else finish(answer);
    } catch (e) {
      setError(describeError(e));
    } finally {
      setBusy(false);
    }
  }

  if (challenge) return <AuthFrame title="Two-step sign-in"
    summary="Confirm it’s you to finish signing in.">
    <AuthChallenge challenge={challenge} onSuccess={finish} onBack={() => { setChallenge(null); setError(null); }} />
  </AuthFrame>;

  return <AuthFrame title="Sign in" summary="Use your account on this Trycord instance."
    foot={<><p>New to this instance?</p><Link to="/register">Create account</Link></>}>
    <form className="tc-auth-form" onSubmit={(event) => void submit(event)} aria-busy={busy}>
      {runningInNativeShell() ? <p className="tb-muted">Signing in to {backendUrl()}</p> : null}
      {error ? <Notice tone="bad">{error}</Notice> : null}
      <TextField label="Username or email" value={username}
        onChange={(event) => setUsername(event.target.value)} autoComplete="username"
        autoCapitalize="off" autoCorrect="off" spellCheck={false} required />
      <TextField label="Password" type="password" value={password}
        onChange={(event) => setPassword(event.target.value)} autoComplete="current-password" required />
      <div className="tc-auth-form-actions">
        <Link to="/forgot">Forgot password?</Link>
        {runningInNativeShell() ? <Button tone="quiet" onClick={requestNativeInstancePicker}>Switch instance</Button> : null}
      </div>
      <Button className="tc-auth-submit" type="submit" disabled={busy || !username.trim() || !password}>
        {busy ? 'Signing in…' : 'Sign in'}
      </Button>
    </form>
  </AuthFrame>;
}
