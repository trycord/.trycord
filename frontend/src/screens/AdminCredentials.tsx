import { useRef, useState, type FormEvent } from 'react';
import { ApiError, request } from '../platform/api';
import { Link } from '../ui/Link';
import { Dialog } from '../ui/overlays';
import { Button, Notice } from '../ui/primitives';
import { LoadState, useRead } from './PageDirectory';
import './admin-operations.css';
import './admin-credentials.css';

const api = '/api/admin/credentials';
const route = '/admin/credentials';
type Credential = {
  key: string; label: string; category: string; description?: string; env?: string | null;
  source: 'environment' | 'instance' | 'none'; set: boolean; readable: boolean | null;
  canWrite: boolean; canClear?: boolean; clearReason?: string | null;
  inUse?: boolean; restartRequired?: boolean; pendingRestart?: boolean;
};
type Action = { kind: 'write' | 'clear'; credential: Credential };
const segment = (item: string) => '/' + encodeURIComponent(item);
const labels: Record<string, string> = {
  mail: 'Mail', voice: 'Voice', storage: 'Storage', database: 'Database',
  deployment: 'Deployment', auth: 'Authentication', security: 'Security', continuum: 'Continuum',
};
const categoryId = (credential: Credential) => credential.category === 'voice-media' ? 'voice' : credential.category;
const categoryName = (value: string) => labels[value] || value.replace(/[-_.]+/g, ' ').replace(/^./, char => char.toUpperCase());

function state(credential: Credential) {
  if (credential.source === 'environment') return 'Host managed';
  if (!credential.set) return 'Not set';
  return credential.readable === false ? 'Cannot be read by the server' : 'Set';
}
function read(signal: AbortSignal) {
  return request<{ credentials: Credential[] }>('GET', api, { signal }).then(result => {
    if (!Array.isArray(result.credentials)) throw new ApiError('UNSUPPORTED', 'Credential tools are not available on this server.', 404);
    return result.credentials;
  }).catch((error: unknown) => {
    if (error instanceof ApiError && error.status === 404) throw new Error('This server version does not provide the credential manager.');
    if (error instanceof ApiError && error.status === 403) throw new Error('Your platform role does not grant access to credential settings.');
    throw new Error('Credential status could not be loaded. Try again.');
  });
}

export function AdminCredentials({ item }: { item?: string }) {
  const resource = useRead(read, []);
  const [updates, setUpdates] = useState<Record<string, Credential>>({});
  const credentials = resource.data?.map(record => updates[record.key] ?? record);
  return <div className="tac-page">
    <LoadState waiting={resource.waiting && 'Reading credential status…'} error={resource.error} retry={resource.retry} />
    {credentials ? <CredentialList key={item || 'all'} credentials={credentials} item={item}
      onCredential={record => setUpdates(previous => ({ ...previous, [record.key]: record }))} /> : null}
  </div>;
}

function CredentialList({ credentials, item, onCredential }: {
  credentials: Credential[]; item?: string; onCredential: (record: Credential) => void;
}) {
  const [action, setAction] = useState<Action | null>(() => {
    const key = new URLSearchParams(globalThis.location?.search || '').get('edit');
    const credential = item && credentials.find(record => record.key === key && categoryId(record) === item
      && record.canWrite && record.source !== 'environment');
    return credential ? { kind: 'write', credential } : null;
  });
  const [notice, setNotice] = useState('');
  const categories = [...new Set(credentials.map(categoryId))];
  const filtered = item ? credentials.filter(credential => categoryId(credential) === item) : credentials;
  const shownCategories = [...new Set(filtered.map(categoryId))];

  function saved(action: Action, credential: Credential) {
    onCredential(credential);
    setNotice((action.kind === 'clear' ? 'Stored credential removed.' : 'Credential saved. Its value will not be shown again.')
      + (credential.pendingRestart ? ' Restart the instance to apply this change.' : ''));
    setAction(null);
  }

  return <>
    <header className="aow-toolbar">
      <div><p className="aow-kicker">Instance / Secrets</p><h2>Credential inventory</h2>
        <p className="tac-meta">See which services are configured. Secret values are write-only.</p></div>
      <dl className="aow-metrics" aria-label="Credential summary">
        <div><dt>Configured</dt><dd>{credentials.filter(record => record.set).length}</dd></div>
        <div><dt>Managed on host</dt><dd>{credentials.filter(record => record.source === 'environment').length}</dd></div>
      </dl>
    </header>
    <nav className="tac-categories" aria-label="Credential categories">
      <Link to={route} aria-current={!item ? 'page' : undefined}>All credentials</Link>
      {categories.map(category => <Link key={category} to={route + segment(category)}
        aria-current={item === category ? 'page' : undefined}>{categoryName(category)}</Link>)}
    </nav>
    {notice ? <Notice tone="good">{notice}</Notice> : null}
    {shownCategories.length ? <div className="aow-sheet">{shownCategories.map(category => <section key={category}>
      <header className="aow-section"><h3>{categoryName(category)}</h3><span>{filtered.filter(record => categoryId(record) === category).length} listed</span></header>
      <ul className="tac-list">
        {filtered.filter(credential => categoryId(credential) === category).map(credential => {
          const writable = credential.canWrite && credential.source !== 'environment';
          const clearable = writable && credential.source === 'instance' && credential.set && credential.canClear !== false;
          return <li className="tac-row" key={credential.key}>
            <div className="tac-page">
              <strong>{credential.label}</strong>
              {credential.description ? <p className="tac-meta">{credential.description}</p> : null}
              {credential.env ? <code>{credential.env}</code> : null}
              {credential.source === 'environment' ? <p className="tac-meta">Change this credential on the deployment host.</p>
                : !writable ? <p className="tac-meta">This credential cannot be changed here.</p> : null}
              {credential.clearReason && !clearable ? <p className="tac-meta">{credential.clearReason}</p> : writable && credential.set
                && credential.inUse ? <p className="tac-meta">In use. Switch the service to another provider before removing this credential.</p> : null}
              {credential.pendingRestart ? <p className="tac-meta">Restart pending</p> : credential.restartRequired
                ? <p className="tac-meta">Changes require a restart</p> : null}
            </div>
            <div className="tac-actions">
              <span className="tac-state" data-state={credential.pendingRestart || credential.readable === false ? 'attention' : credential.set ? 'ready' : 'na'}>{state(credential)}</span>
              {writable ? <Button type="button" tone="quiet"
                aria-label={(credential.set ? 'Replace ' : 'Add ') + credential.label}
                onClick={() => { setNotice(''); setAction({ kind: 'write', credential }); }}>{credential.set ? 'Replace' : 'Add credential'}</Button> : null}
              {clearable ? <details className="aow-disclosure">
                <summary aria-label={'Manage stored ' + credential.label}>Manage</summary>
                <Button type="button" tone="danger" aria-label={'Remove ' + credential.label}
                  onClick={() => { setNotice(''); setAction({ kind: 'clear', credential }); }}>Remove</Button>
              </details> : null}
            </div>
          </li>;
        })}
      </ul>
    </section>)}</div> : <p className="aow-empty">{item ? 'That category is not available on this server.' : 'No service credentials are listed by this server.'}</p>}
    {action ? <CredentialDialog action={action} cancel={() => setAction(null)} onSave={saved} /> : null}
  </>;
}

function failureMessage(error: unknown) {
  // A transport failure can include arbitrary text. Never render a message that could echo a credential.
  if (error instanceof ApiError) {
    if (error.status === 403) return 'This credential is not writable by your platform role or is now managed by the host.';
    if (error.status === 404) return 'This credential is no longer available. Reload the page to review the current list.';
    if (error.status === 409) return 'The change was blocked because the credential is in use or the configuration changed. Review the service settings and try again.';
    if (error.status === 400 || error.status === 422) return 'The server rejected this credential or operation. Check the input and service configuration.';
    if (error.status === 429) return 'Too many changes were attempted. Wait a moment and try again.';
  }
  return 'The server did not confirm the change. Reload the page to review the current status.';
}

function CredentialDialog({ action, cancel, onSave }: {
  action: Action; cancel: () => void; onSave: (action: Action, credential: Credential) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const working = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const { credential, kind } = action;
  const clear = kind === 'clear';
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (working.current) return;
    const value = input.current?.value || '';
    if (!clear && (!value.trim() || value.length > 4096 || /[\u0000-\u001f\u007f]/.test(value))) {
      setError('Enter a non-empty credential of at most 4096 characters without control characters.'); return;
    }
    working.current = true; setBusy(true); setError('');
    if (input.current) input.current.value = '';
    try {
      const result = await request<{ credential: Credential }>(clear ? 'DELETE' : 'PUT', api + segment(credential.key),
        { body: clear ? { confirm: true } : { value } });
      if (result.credential?.key !== credential.key) throw new Error('Unconfirmed credential change');
      onSave(action, result.credential);
    } catch (problem) {
      setError(failureMessage(problem));
    } finally { working.current = false; setBusy(false); }
  }
  return <Dialog open title={(clear ? 'Remove ' : credential.set ? 'Replace ' : 'Add ') + credential.label + '?'}
    onClose={() => { if (!working.current) cancel(); }}
    description={clear ? 'This removes the saved credential from Trycord. It does not revoke the credential at the provider, and anything that uses it may stop working.'
      : 'The value is never shown after saving. Make sure the new credential works with the intended service before replacing an active one.'}>
    <form className="tac-page" onSubmit={submit} autoComplete="off">
      {!clear ? <label className="ui-field">New credential
        <input ref={input} className="ui-input" type="password" maxLength={4096} required autoComplete="new-password" spellCheck={false} disabled={busy} />
      </label> : null}
      {error ? <Notice tone="bad">{error}</Notice> : null}
      <div className="tac-actions">
        <Button type="button" tone="quiet" onClick={cancel} disabled={busy}>Cancel</Button>
        <Button type="submit" disabled={busy}>{busy ? 'Working…' : clear ? 'Remove credential' : 'Save credential'}</Button>
      </div>
    </form>
  </Dialog>;
}
