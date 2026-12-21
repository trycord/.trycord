import { useEffect, useRef, useState } from 'react';
import { ApiError, request } from '../../platform/api';
import { botInstallPath, isBotInstallCode } from '../../platform/botInstallLinks';
import { communityRoute } from '../../platform/pagesApi';
import { clearLocalSession } from '../../platform/session';
import { Link } from '../../ui/Link';
import { Button, Notice } from '../../ui/primitives';
import './bot-install-consent.css';

type Target = { id: string; name: string };
type Preview = {
  application: { id: string; name: string; description?: string | null };
  scopes: { name: string; description: string }[];
  targets: Target[]; destinationRestricted?: boolean; revision: string; expiresAt?: string;
};
type Installed = { installation: { serverId: string; serverName: string } };

const unavailable = 'This installation link does not exist, has expired, or has been withdrawn.';
function failureText(error: unknown) {
  if (error instanceof ApiError) {
    if (error.status === 404) return unavailable;
    if (error.status === 403) return 'This account cannot install the bot in that community. Check your permissions and review the link again.';
    if (error.status === 401) return 'Your session has ended. Sign in again to continue.';
    if (error.status === 409) return 'The bot may already be installed, or the requested access has changed. Check the link again before continuing.';
    return error.message;
  }
  return 'The instance could not complete the request. Try again.';
}

export function BotInstallConsent({ code, signedIn = true }: { code: string; signedIn?: boolean }) {
  const [preview, setPreview] = useState<Preview>();
  const [serverId, setServerId] = useState('');
  const [reading, setReading] = useState(signedIn && isBotInstallCode(code));
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [reauth, setReauth] = useState(false);
  const [installed, setInstalled] = useState<Installed['installation']>();
  const [attempt, setAttempt] = useState(0);
  const inFlight = useRef(false);
  const feedback = useRef<HTMLDivElement>(null);
  const success = useRef<HTMLDivElement>(null);
  const valid = isBotInstallCode(code);
  const endpoint = (code.startsWith('tcba_') ? '/api/bot-applications/install/' : '/api/bot-installs/') + encodeURIComponent(code);

  useEffect(() => {
    if (!valid || !signedIn) return;
    const controller = new AbortController();
    setReading(true); setPreview(undefined); setServerId(''); setError(''); setReauth(false);
    void request<Preview>('GET', endpoint, { signal: controller.signal }).then(value => {
      if (!controller.signal.aborted) setPreview(value);
    }).catch((failure: unknown) => {
      if (controller.signal.aborted) return;
      setReauth(failure instanceof ApiError && failure.status === 401);
      setError(failureText(failure));
    }).finally(() => {
      if (!controller.signal.aborted) setReading(false);
    });
    return () => controller.abort();
  }, [attempt, endpoint, signedIn, valid]);

  useEffect(() => { if (error) feedback.current?.focus(); }, [error]);
  useEffect(() => { if (installed) success.current?.focus(); }, [installed]);

  const destinationRestricted = code.startsWith('tcbi_') || preview?.destinationRestricted === true;
  const target = destinationRestricted
    ? preview?.targets.length === 1 ? preview.targets[0] : undefined
    : preview?.targets.find(entry => entry.id === serverId);
  const canReview = destinationRestricted ? Boolean(target) : Boolean(preview?.targets.length);
  async function accept() {
    if (!target || !preview || inFlight.current || error) return;
    inFlight.current = true;
    setSubmitting(true);
    try {
      const result = await request<Installed>('POST', endpoint + '/accept', {
        body: { serverId: target.id, revision: preview.revision },
      });
      setInstalled(result.installation);
    } catch (failure) {
      // The next attempt must use a fresh server review and explicit consent.
      setPreview(undefined); setServerId('');
      setReauth(failure instanceof ApiError && failure.status === 401);
      setError(failureText(failure));
    } finally { inFlight.current = false; setSubmitting(false); }
  }
  const expiryDate = preview?.expiresAt && new Date(preview.expiresAt);
  const expiry = expiryDate && Number.isFinite(expiryDate.getTime()) ? expiryDate.toLocaleString() : '';
  const signInPath = '/login?next=' + encodeURIComponent(botInstallPath(code));
  const app = preview?.application;
  const initials = app?.name.trim().split(/\s+/u).slice(0, 2).map(word => Array.from(word)[0]).join('').toLocaleUpperCase() || 'TC';
  return <main className="tc-bot-consent">
    <div className="tc-bot-consent-shell">
      <div className="tc-bot-consent-brand"><span aria-hidden="true">
        <svg viewBox="0 0 100 100" focusable="false"><path fill="currentColor" d="M50 9 L88 78 Q90 82 85 82 L65 82 L50 56 L35 82 L15 82 Q10 82 12 78 Z"/>
          <path fill="#101114" d="M39 70 L50 51 L61 70 Z M49 31 L67 31 L67 40 L58 40 L58 49 L49 49 Z"/><circle fill="#101114" cx="72" cy="58" r="7"/></svg>
      </span><strong>Trycord</strong><small>APP CONNECTIONS</small></div>
      <header className="tc-bot-consent-hero">
        {app ? <div className="tc-bot-consent-identity"><span className="tc-bot-consent-monogram" aria-hidden="true">{initials}</span><span>BOT APPLICATION</span></div> : null}
        <h1>{installed ? 'Bot added' : app ? 'Add ' + app.name : 'Add a bot to Trycord'}</h1>
        {app?.description && !installed ? <p className="tc-bot-consent-description">{app.description}</p> : null}
        <p>{installed ? 'The permissions you approved apply to this community only.' : 'Review what the bot can do before granting access to a community on this instance.'}</p>
        {expiry && !installed ? <p className="tc-bot-consent-meta">Link expires <time dateTime={preview?.expiresAt}>{expiry}</time></p> : null}
      </header>
      <div className="tc-bot-consent-body">
        {!valid ? <Notice tone="bad">{unavailable}</Notice> : null}
        {valid && !signedIn ? <div className="tc-bot-consent-state">
          <h2>Sign in to continue</h2><p>We’ll return you to this link after sign-in. Nothing is installed until you approve.</p>
          <Link className="ui-button" to={signInPath}>Sign in to review</Link>
        </div> : null}
        {reading ? <p role="status">Reading installation link…</p> : null}
        {error ? <div ref={feedback} tabIndex={-1} className="tc-bot-consent-state">
          <Notice tone="bad">{error}</Notice>
          {reauth
            ? <Link className="ui-button" to={signInPath} onClick={clearLocalSession}>Sign in again</Link>
            : <Button tone="quiet" onClick={() => setAttempt(value => value + 1)}>Check link again</Button>}
        </div> : null}
        {installed ? <div ref={success} tabIndex={-1} className="tc-bot-consent-state">
          <p role="status">Installed in {installed.serverName}.</p>
          <Link className="ui-button" to={communityRoute(installed.serverId)}>Open community</Link>
        </div> : preview ? <>
          <section aria-labelledby="tc-bot-access-heading">
            <h2 id="tc-bot-access-heading">Requested permissions</h2>
            {!preview.scopes.length ? <p>No additional permissions requested.</p>
              : <ul className="tc-bot-consent-scopes">{preview.scopes.map(scope => <li key={scope.name}>
                <span aria-hidden="true">→</span><div><p>{scope.description}</p><code>{scope.name}</code></div>
              </li>)}</ul>}
          </section>
          <section aria-labelledby="tc-bot-target-heading">
            <h2 id="tc-bot-target-heading">{destinationRestricted ? 'Specified community' : 'Choose a community'}</h2>
            {canReview ? <form aria-busy={submitting} onSubmit={event => { event.preventDefault(); void accept(); }}>
              {destinationRestricted ? <p>Only the community specified by this link can approve the installation.</p>
                : <label className="ui-field">Community
                  <select className="ui-input" value={serverId} onChange={event => setServerId(event.target.value)} disabled={submitting} required>
                    <option value="">Select a community</option>
                    {preview.targets.map(entry => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
                  </select>
                </label>}
              {target ? <p className="tc-bot-consent-destination">Grant <strong>{preview.application.name}</strong> the listed permissions in <strong>{target.name}</strong>.</p>
                : <p>Only communities where you can install this bot are listed.</p>}
              <div className="tc-bot-consent-actions">
                <Link to="/communities">Cancel</Link>
                <Button type="submit" disabled={!target || submitting}>{submitting ? 'Installing…' : 'Install bot with these permissions'}</Button>
              </div>
            </form> : <p>{destinationRestricted ? 'The specified community is not eligible for this account. Ask a manager of that community to review the link.' : 'No communities are eligible for this account. Communities where the bot is already installed won’t appear.'}</p>}
          </section>
        </> : null}
      </div>
      <footer>Opening a link never grants a bot access.</footer>
    </div>
  </main>;
}
