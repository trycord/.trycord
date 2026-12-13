import { useState, type FormEvent } from 'react';
import { request, type SessionAnswer } from '../platform/api';
import { backendUrl } from '../platform/config';
import { navigate } from '../platform/router';
import { signIn } from '../platform/session';
import { Button, Card, Notice } from '../ui/primitives';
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
  // Same public document routes as the existing client. The public site can
  // be configured separately from this rebuild, without transferring auth.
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
        } else { signIn(answer); navigate('/'); }
      } else if (mode === 'forgot') {
        const answer = await request<{ message?: string }>('POST', '/api/auth/forgot-password',
          { auth: false, body: { email: email.trim() } });
        setMessage({ ok: true, text: answer.message || 'If an account exists for that email, it will receive a reset link.' });
        setDone(true);
      } else if (mode === 'reset') {
        if (!token) throw new Error('This password reset link is incomplete.');
        if (password !== confirmation) throw new Error('The passwords do not match.');
        const answer = await request<SessionAnswer>('POST', '/api/auth/reset-password',
          { auth: false, body: { token, newPassword: password, confirmPassword: confirmation } });
        signIn(answer);
        history.replaceState(null, '', '/login');
        navigate('/');
      } else {
        if (!token) throw new Error('This verification link is incomplete.');
        await request('POST', '/api/auth/verify-email', { auth: false, body: { token } });
        setDone(true);
        history.replaceState(null, '', '/login');
        setMessage({ ok: true, text: 'Email verified. You can now sign in.' });
      }
    } catch (error) { setMessage({ ok: false, text: readable(error) }); }
    finally { setBusy(false); }
  }
  const register = mode === 'register';
  const reset = mode === 'reset';
  const verify = mode === 'verify';
  const title = register ? 'Create an account' : reset ? 'Reset password' : verify ? 'Verify email' : 'Forgot password';
  return <Page group="Account access" title={title}
    summary={register ? 'Join this Trycord instance.' : verify ? 'Confirm the email address linked to your account.' : 'Recover access to your Trycord account.'}
    actions={<PageLink to="/login">Back to sign in</PageLink>}>
    <Card>
      {message ? <Notice tone={message.ok ? 'good' : 'bad'}>{message.text}</Notice> : null}
      {!done ? <form className="tp-stack" onSubmit={(event) => void submit(event)}>
        {register ? <>
          <label className="tp-field">Username<input className="ui-input" autoComplete="username" value={username}
            maxLength={32} minLength={2} pattern="[A-Za-z0-9_.]+" required onChange={(event) => setUsername(event.currentTarget.value)} /></label>
          <label className="tp-field">Display name <span className="tp-meta">Optional</span>
            <input className="ui-input" autoComplete="nickname" value={displayName} maxLength={32}
              onChange={(event) => setDisplayName(event.currentTarget.value)} /></label>
        </> : null}
        {register || mode === 'forgot' ? <label className="tp-field">Email
          {register ? <span className="tp-meta">Used to verify and recover your account. Some instances require it.</span> : null}
          <input className="ui-input" type="email" autoComplete="email" value={email} required={!register}
            onChange={(event) => setEmail(event.currentTarget.value)} /></label> : null}
        {register || reset ? <label className="tp-field">{reset ? 'New password' : 'Password'}
          <input className="ui-input" type="password" autoComplete="new-password" value={password}
            required onChange={(event) => setPassword(event.currentTarget.value)} /></label> : null}
        {reset ? <label className="tp-field">Confirm password
          <input className="ui-input" type="password" autoComplete="new-password" value={confirmation}
            required onChange={(event) => setConfirmation(event.currentTarget.value)} /></label> : null}
        {register ? <>
          <LoadState waiting={legal.waiting} error={legal.error} retry={legal.retry} />
          {legal.data ? <fieldset className="tp-fieldset"><legend>Terms and privacy</legend>
            <label><input type="checkbox" checked={accepted} required onChange={(event) => setAccepted(event.currentTarget.checked)} />
              {' '}I accept the <PaperLink name="terms" /> and <PaperLink name="privacy" />.</label>
            <span className="tp-meta">Terms v{legal.data.termsVersion} · Privacy v{legal.data.privacyVersion}</span>
          </fieldset> : null}
        </> : null}
        <div><Button type="submit" disabled={busy || (register && (!accepted || !legal.data?.termsVersion || !legal.data.privacyVersion))}>
          {busy ? 'Working…' : register ? 'Create account' : reset ? 'Reset password' : verify ? 'Verify email' : 'Send reset link'}
        </Button></div>
      </form> : null}
    </Card>
  </Page>;
}
