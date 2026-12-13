import { useEffect, useRef, useState } from 'react';
import { ApiError, request } from '../../platform/api';
import { botInstallPath, isBotInstallCode } from '../../platform/botInstallLinks';
import { communityRoute } from '../../platform/pagesApi';
import { clearLocalSession } from '../../platform/session';
import { Link } from '../../ui/Link';
import { Button, Card, Notice } from '../../ui/primitives';
import './bot-install-consent.css';

type Target = { id: string; name: string };
type Preview = {
  application: { id: string; name: string; description?: string | null };
  scopes: { name: string; description: string }[];
  targets: Target[]; revision: string; expiresAt: string;
};
type Installed = { installation: { serverId: string; serverName: string } };

const unavailable = 'This installation link does not exist, has expired, or has been withdrawn.';
function failureText(error: unknown) {
  if (error instanceof ApiError) {
    if (error.status === 404) return unavailable;
    if (error.status === 403) return 'This account cannot install the bot in that community. Check your permissions and review the link again.';
    if (error.status === 401) return 'Your session has ended. Sign in again to continue.';
    if (error.status === 409) return 'This review is no longer current, or the bot is already installed. Check the link again before continuing.';
    return error.message;
  }
  return 'The instance could not complete the request. Try again.';
}

export function BotInstallConsent({ code }: { code: string }) {
  const [preview, setPreview] = useState<Preview>();
  const [serverId, setServerId] = useState('');
  const [reading, setReading] = useState(isBotInstallCode(code));
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [reauth, setReauth] = useState(false);
  const [installed, setInstalled] = useState<Installed['installation']>();
  const [attempt, setAttempt] = useState(0);
  const inFlight = useRef(false);
  const feedback = useRef<HTMLDivElement>(null);
  const success = useRef<HTMLDivElement>(null);
  const valid = isBotInstallCode(code);
  const endpoint = '/api/bot-installs/' + encodeURIComponent(code);

  useEffect(() => {
    if (!valid) return;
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
  }, [attempt, endpoint, valid]);

  useEffect(() => { if (error) feedback.current?.focus(); }, [error]);
  useEffect(() => { if (installed) success.current?.focus(); }, [installed]);

  const target = preview?.targets.find(entry => entry.id === serverId);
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
      // The next attempt must use a fresh server review and explicit selection.
      setPreview(undefined); setServerId('');
      setReauth(failure instanceof ApiError && failure.status === 401);
      setError(failureText(failure));
    } finally { inFlight.current = false; setSubmitting(false); }
  }
  const expiryDate = preview && new Date(preview.expiresAt);
  const expiry = expiryDate && Number.isFinite(expiryDate.getTime()) ? expiryDate.toLocaleString() : '';
  return <section className="tc-bot-consent" aria-labelledby="tc-bot-consent-title">
    <header>
      <p className="tc-bot-consent-kicker">Trycord developer platform</p>
      <h1 id="tc-bot-consent-title">Review bot installation</h1>
      <p>This link works on this Trycord instance only. Opening it does not install anything.</p>
    </header>
    {!valid ? <Notice tone="bad">{unavailable}</Notice> : null}
    {reading ? <p role="status">Reading installation link…</p> : null}
    {error ? <div ref={feedback} tabIndex={-1} className="tc-bot-consent-error">
      <Notice tone="bad">{error}</Notice>
      {reauth
        ? <Link className="ui-button ui-button--quiet" to={'/login?next=' + encodeURIComponent(botInstallPath(code))} onClick={clearLocalSession}>Sign in again</Link>
        : <Button tone="quiet" onClick={() => setAttempt(value => value + 1)}>Check link again</Button>}
    </div> : null}
    {installed ? <div ref={success} tabIndex={-1}>
      <Card title="Bot installed"><p role="status">Installed in {installed.serverName}.</p>
        <Link className="ui-button ui-button--quiet" to={communityRoute(installed.serverId)}>Open community</Link>
      </Card>
    </div> : preview ? <>
      <Card title={preview.application.name}>
        {preview.application.description ? <p className="tc-bot-consent-description">{preview.application.description}</p> : null}
        <p>Application ID: <code>{preview.application.id}</code></p>
        {expiry ? <p>Link expires: <time dateTime={preview.expiresAt}>{expiry}</time></p> : null}
      </Card>
      <Card title="Requested permissions">
        {!preview.scopes.length ? <p>No additional permissions requested.</p>
          : <ul className="tc-bot-consent-scopes">{preview.scopes.map(scope => <li key={scope.name}>
            <strong><code>{scope.name}</code></strong><p>{scope.description}</p>
          </li>)}</ul>}
      </Card>
      <Card title="Choose a community">
        {preview.targets.length ? <form aria-busy={submitting} onSubmit={event => { event.preventDefault(); void accept(); }}>
          <label className="ui-field">Community
            <select className="ui-input" value={serverId} onChange={event => setServerId(event.target.value)} disabled={submitting} required>
              <option value="">Select a community</option>
              {preview.targets.map(entry => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
            </select>
          </label>
          <p>Only communities where you are allowed to install this bot are listed.</p>
          {target ? <p>This will give <strong>{preview.application.name}</strong> the listed permissions in <strong>{target.name}</strong>.</p> : null}
          <div className="tc-bot-consent-actions">
            <Button type="submit" disabled={!target || submitting}>{submitting ? 'Installing…' : 'Install bot with these permissions'}</Button>
            <Link to="/communities">Cancel</Link>
          </div>
        </form> : <p>No communities are eligible for this account. Ask a community manager to review the link.</p>}
      </Card>
    </> : null}
  </section>;
}
