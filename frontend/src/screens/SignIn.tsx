import { Link } from '../ui/Link';

import { useEffect, useRef, useState, type FormEvent } from 'react';

import { Api, ApiError, type MfaChallenge, type SessionAnswer } from '../platform/api';
import { currentPath, encryptionReturnPath, loginReturnPath, navigate, TWO_STEP_ENTRY, TWO_STEP_SETTINGS } from '../platform/router';
import { federatedLocation } from '../platform/federatedRoutes';
import { signIn } from '../platform/session';
import { appealTicketPath } from '../platform/supportLinks';
import { Button, Notice, TextField } from '../ui/primitives';
import { scraplinePath } from '../features/activities/activityCatalog';
import { scraplineAuthRoute, scraplineSignInReturn } from '../features/activities/scraplineAuthEntry';
import { ConnectionSelector } from '../features/connection/ConnectionSelector';
import { AuthFrame } from './AuthFrame';
import { AuthPasswordField } from './AuthPasswordField';
import { AuthChallenge } from './AuthChallenge';
import { consentAuthLink, consentReturn } from './auth-continuation';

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

export function SignIn({ sessionIssue }: { sessionIssue?: string } = {}) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [challenge, setChallenge] = useState<MfaChallenge | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [appealLink, setAppealLink] = useState<string | null>(null);
  const returnFocus = useRef(false);
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (!challenge && returnFocus.current) {
      returnFocus.current = false;
      form.current?.querySelector<HTMLInputElement>('[autocomplete="username"]')?.focus();
    }
  }, [challenge]);

  const consent = consentReturn();
  const botInstall = Boolean(consent?.startsWith('/bot-install/'));
  const gameReturn = currentPath() === '/login' ? scraplineSignInReturn(location.search) : null;
  function finish(answer: SessionAnswer): void {
    signIn(answer);
    const current = currentPath();
    // Old public sign-in links may name an in-app destination, never an origin.
    const next = new URLSearchParams(location.search).getAll('next');
    const requested = current === '/login' && next.length===1 ? loginReturnPath(next[0]!) : null;
    const safeRequested = requested === '/invite' || requested?.startsWith('/invite/') ? consent
      : requested===scraplinePath ? gameReturn : scraplineAuthRoute(requested) ? scraplinePath : requested;
    const directGame = scraplineAuthRoute(current) ? scraplinePath : null;
    const setup = current.replace(/\/$/, '') === TWO_STEP_ENTRY || safeRequested === TWO_STEP_ENTRY ? TWO_STEP_SETTINGS : null;
    const resume = current === '/home/activities' || current === '/home/relay' || current === '/home/relay/missions' || current === '/home/bridge' || /^\/home\/bridge\/crew\/[A-Za-z0-9_-]+$/.test(current) || /^\/server\/[A-Za-z0-9_-]+\/channel\/[A-Za-z0-9_-]+\/bridge$/.test(current) || current === '/home/andromeda' || current === '/home/containment' || current === '/home/velocity' || current === '/home/velocity/workshop' || current === '/home/sovereign' || current === '/home/blackout' || /^\/server\/[A-Za-z0-9_-]+\/channel\/[A-Za-z0-9_-]+\/relay\/(?:practice|versus|defense)$/.test(current) || current === '/federation' || !!federatedLocation(current)
      || /^\/(?:developer|portal)(?:\/(?:keys|applications|webhooks))?$/.test(current);
    const adminReturn = /^\/admin(?:\/|$)/.test(current) ? loginReturnPath(current) : null;
    navigate(consent || setup || safeRequested || directGame || encryptionReturnPath(current, location.hash) || adminReturn || (resume ? current : '/'), { replace: true });
  }

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    setAppealLink(null);
    try {
      const answer = await Api.login({ username: username.trim(), password });
      if ('mfaRequired' in answer) { setPassword(''); setChallenge(answer); }
      else finish(answer);
    } catch (e) {
      setError(describeError(e));
      if (e instanceof ApiError && e.code === 'ACCOUNT_ENFORCED') {
        setAppealLink(appealTicketPath((e.details as { actionId?: unknown } | null)?.actionId));
      }
    } finally {
      setBusy(false);
    }
  }

  return <AuthFrame title={challenge ? 'Two-step sign-in' : 'Sign in'}
    summary={challenge ? 'Confirm it’s you to finish signing in.' : botInstall
      ? 'Sign in on this instance to review the bot, its permissions, and where to install it.'
      : gameReturn ? 'Use your Trycord account on this instance to continue to Scrapline.' : 'Use your account on this instance.'}
    phase={challenge ? 'challenge' : 'login'}
    tools={!challenge && !botInstall ? <ConnectionSelector disabled={busy} recoveringSession={Boolean(sessionIssue)} /> : undefined}
    foot={!challenge ? <><p>New to this instance?</p><Link to={consentAuthLink('/register', consent)}>Create account</Link></> : undefined}>
    {challenge ? <AuthChallenge challenge={challenge} onSuccess={finish} onBack={() => {
      returnFocus.current = true; setChallenge(null); setError(null);
    }} /> : <form className="tc-auth-form" ref={form} onSubmit={(event) => void submit(event)} aria-busy={busy}>
      {!error && sessionIssue ? <Notice>{sessionIssue}</Notice> : null}
      {error ? <Notice tone="bad">{error}{appealLink ? <> <Link to={appealLink}>Think we got it wrong? Submit an appeal ticket.</Link></> : null}</Notice> : null}
      <TextField label="Username or email" value={username}
        onChange={(event) => setUsername(event.target.value)} autoComplete="username"
        autoCapitalize="off" autoCorrect="off" spellCheck={false} disabled={busy} required />
      <AuthPasswordField label="Password" value={password} disabled={busy}
        onChange={(event) => setPassword(event.target.value)} autoComplete="current-password" required />
      <div className="tc-auth-form-actions">
        <Link to="/forgot">Forgot password?</Link>
        {botInstall ? <Link to="/login">Leave installation link</Link> : null}
      </div>
      <Button className="tc-auth-submit" type="submit" disabled={busy || !username.trim() || !password}>
        {busy ? 'Signing in…' : 'Sign in'}
      </Button>
    </form>}
  </AuthFrame>;
}
