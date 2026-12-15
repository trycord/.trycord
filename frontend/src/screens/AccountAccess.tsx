import { useState, type FormEvent } from 'react';
import { request, type MfaChallenge, type SessionAnswer } from '../platform/api';
import { backendUrl } from '../platform/config';
import { navigate, routeHref } from '../platform/router';
import { signIn } from '../platform/session';
import { Button, Card, Notice, TextField } from '../ui/primitives';
import { Link } from '../ui/Link';
import { AuthFrame } from './AuthFrame';
import { AuthPasswordField } from './AuthPasswordField';
import { AuthChallenge } from './AuthChallenge';
import { consentAuthLink, consentReturn } from './auth-continuation';
import { LoadState, Page, PageLink, readable, useRead } from './PageDirectory';

type Legal = { termsVersion: string; privacyVersion: string; updated?: string };
const papers: Record<string, { label: string; path: string }> = {
  terms: { label: 'Terms of Service', path: '/terms' },
  privacy: { label: 'Privacy Policy', path: '/privacy' },
  'instances-terms': { label: 'Official instance terms', path: '/instances-terms' },
  'trust-and-safety': { label: 'Trust & Safety', path: '/trust-and-safety' },
  security: { label: 'Security', path: '/security' },
  support: { label: 'Support', path: '/support' },
};

export function publicDocument(path: string) {
  // The separately configured public site receives no auth state.
  const source = import.meta.env.VITE_TRYCORD_PUBLIC_SITE || backendUrl();
  try {
    const url = new URL(source);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return null;
    const target = new URL(path, url.origin);
    if (target.origin === globalThis.location?.origin && target.pathname === globalThis.location?.pathname) return null;
    return target.href;
  } catch { return null; }
}

function PaperLink({ name }: { name: string }) {
  const paper = papers[name];
  if (!paper) return null;
  const href = publicDocument(paper.path);
  return href ? <a href={href} target="_blank" rel="noopener noreferrer">{paper.label}</a> : <span>{paper.label}</span>;
}

export function PublicDocument({ name }: { name: string }) {
  const info = papers[name];
  const href = info ? publicDocument(info.path) : null;
  return <Page group="Public information" title={info?.label || 'Public documents'}
    summary="Trycord’s public site publishes the current documents and help for this instance." actions={<PageLink to="/login">Back to sign in</PageLink>}>
    <Card title="Public site">
      {href ? <a className="ui-button ui-button--quiet tp-link" href={href} target="_blank" rel="noopener noreferrer">Open {info?.label}</a>
        : <Notice>This installation has not exposed a separate public document at this address.</Notice>}
      <p className="tp-meta"><PaperLink name="terms" /> · <PaperLink name="privacy" /></p>
    </Card>
  </Page>;
}

export function AccountAccess({ mode, token }: { mode: 'register' | 'forgot' | 'reset' | 'verify'; token?: string }) {
  const legal = useRead((signal) => mode === 'register'
    ? request<Legal>('GET', '/api/legal', { signal, auth: false }) : Promise.resolve(null), [mode]);
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [accepted, setAccepted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [done, setDone] = useState(false);
  const [challenge, setChallenge] = useState<MfaChallenge | null>(null);
  const consent = mode === 'register' ? consentReturn() : null;
  function finish(answer: SessionAnswer) { signIn(answer); navigate(consent || '/', { replace: true }); }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || done) return;
    setMessage(null);
    setBusy(true);
    try {
      if (mode === 'register') {
        if (!accepted || !legal.data?.termsVersion || !legal.data.privacyVersion) return;
        const answer = await request<SessionAnswer & { pendingApproval?: boolean }>('POST', '/api/auth/register',
          { auth: false, body: { username: username.trim(), displayName: displayName.trim(), password,
            ...(email.trim() ? { email: email.trim() } : {}), termsVersion: legal.data.termsVersion, privacyVersion: legal.data.privacyVersion } });
        if (answer.pendingApproval) {
          setDone(true);
          setMessage({ ok: true, text: 'Account created. You can sign in once an administrator approves it.' });
        } else finish(answer);
      } else if (mode === 'forgot') {
        const answer = await request<{ message?: string }>('POST', '/api/auth/forgot-password',
          { auth: false, body: { email: email.trim() } });
        setMessage({ ok: true, text: answer.message || 'If an account exists for that email, it will receive a reset link.' });
        setDone(true);
      } else if (mode === 'reset') {
        if (!token) throw new Error('This password reset link is incomplete.');
        if (password !== confirmation) throw new Error('The passwords do not match.');
        const answer = await request<SessionAnswer | MfaChallenge>('POST', '/api/auth/reset-password',
          { auth: false, body: { token, newPassword: password, confirmPassword: confirmation } });
        setPassword(''); setConfirmation('');
        history.replaceState(null, '', routeHref('/login'));
        if ('mfaRequired' in answer) setChallenge(answer);
        else finish(answer);
      } else {
        if (!token) throw new Error('This verification link is incomplete.');
        await request('POST', '/api/auth/verify-email', { auth: false, body: { token } });
        setDone(true);
        history.replaceState(null, '', routeHref('/login'));
        setMessage({ ok: true, text: 'Email verified. You can now sign in.' });
      }
    } catch (error) { setMessage({ ok: false, text: readable(error) }); }
    finally { setBusy(false); }
  }
  const register = mode === 'register';
  const reset = mode === 'reset';
  const verify = mode === 'verify';
  const forgot = mode === 'forgot';
  const missingToken = (reset || verify) && !token;
  const title = register ? 'Create an account' : reset ? 'Reset password' : verify ? 'Verify email' : 'Forgot password';
  return <AuthFrame title={challenge ? 'Two-step sign-in' : title}
    phase={challenge ? 'challenge' : mode} verified={verify && done && message?.ok === true}
    summary={challenge ? 'Your password has been changed. Complete your second factor to sign in.'
      : register ? consent?.startsWith('/bot-install/')
        ? 'Create an account on this instance. Bot installation still requires an eligible community.'
        : 'Join this Trycord instance.'
      : forgot ? 'Enter the email address linked to your account.'
      : verify ? 'Confirm the email address linked to your account.'
      : 'Choose a new password for this Trycord instance.'}
    foot={!challenge ? <Link to={consentAuthLink('/login', consent)}>Back to sign in</Link> : undefined}>
    {challenge ? <AuthChallenge challenge={challenge} onSuccess={finish} onBack={() => navigate('/login', { replace: true })} /> : <>
    {missingToken ? <Notice tone="bad">{reset ? 'This password reset link is incomplete.' : 'This verification link is incomplete.'}</Notice> : null}
    {message && done ? <Notice tone="good">{message.text}</Notice> : null}
    {!done && !missingToken ? <form className="tc-auth-form" onSubmit={(event) => void submit(event)} aria-busy={busy}>
      {message && !message.ok ? <Notice tone="bad">{message.text}</Notice> : null}
      {register ? <>
        <TextField label="Username" autoComplete="username" value={username}
          autoCapitalize="off" autoCorrect="off" spellCheck={false}
          disabled={busy} maxLength={32} minLength={2} pattern="[A-Za-z0-9_.]+" required onChange={(event) => setUsername(event.currentTarget.value)} />
        <TextField label="Display name" hint="Optional" autoComplete="nickname" value={displayName}
          disabled={busy} maxLength={32} onChange={(event) => setDisplayName(event.currentTarget.value)} />
      </> : null}
      {register || forgot ? <TextField label="Email" type="email" autoComplete="email" value={email}
        hint={register ? 'Used for verification and account recovery. Some instances require it.' : undefined}
        disabled={busy} required={!register} onChange={(event) => setEmail(event.currentTarget.value)} /> : null}
      {register || reset ? <AuthPasswordField label={reset ? 'New password' : 'Password'}
        disabled={busy} autoComplete="new-password" value={password}
        required onChange={(event) => setPassword(event.currentTarget.value)} /> : null}
      {reset ? <AuthPasswordField label="Confirm password" disabled={busy} autoComplete="new-password" value={confirmation}
        required onChange={(event) => setConfirmation(event.currentTarget.value)} /> : null}
      {register ? <>
        <LoadState waiting={legal.waiting} error={legal.error} retry={legal.retry} />
        {legal.data ? <fieldset className="tc-auth-legal"><legend>Terms and privacy</legend>
          <label><input type="checkbox" checked={accepted} disabled={busy} required onChange={(event) => setAccepted(event.currentTarget.checked)} />
            <span>I accept the <PaperLink name="terms" /> and <PaperLink name="privacy" />.</span></label>
          <small>Terms v{legal.data.termsVersion} · Privacy v{legal.data.privacyVersion}</small>
        </fieldset> : null}
      </> : null}
      <Button className="tc-auth-submit" type="submit"
        disabled={busy || (register && (!accepted || !legal.data?.termsVersion || !legal.data.privacyVersion))}>
        {busy ? 'Working…' : register ? 'Create account' : reset ? 'Reset password' : verify ? 'Verify email' : 'Send reset link'}
      </Button>
    </form> : null}
    </>}
  </AuthFrame>;
}
