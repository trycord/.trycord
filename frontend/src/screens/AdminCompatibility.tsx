import { useState, type FormEvent } from 'react';
import { request } from '../platform/api';
import { allowed, platformAdminApi as api, type PlatformIdentity, type Setting } from '../platform/platformAdminApi';
import { Dialog } from '../ui/overlays';
import { Button, Card, Notice } from '../ui/primitives';
import { DateLabel, LoadState, readable, useRead } from './PageDirectory';
import './admin-operations.css';

type Diagnostic = { state?: string; detail?: unknown };
type DiagnosticReport = { overall?: string; generatedAt?: string; instanceId?: string; version?: string; node?: string; subsystems?: Record<string, Diagnostic> };
const diagnosticDetails = ['dialect', 'connected', 'failures', 'provider', 'mode', 'heartbeatMs', 'peers', 'trusted',
  'recentEvents', 'failingDeliveries', 'workers', 'queued', 'running', 'failed', 'failedEver', 'kinds', 'tables'] as const;
const friendly = (value: string) => value.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_-]/g, ' ')
  .replace(/^./, c => c.toUpperCase());
const entry = (value: unknown) => value && typeof value === 'object' ? value as Record<string, unknown> : {};

export function AdminDiagnostics() {
  const report = useRead(signal => request<DiagnosticReport>('GET', '/api/admin/diagnostics', { signal, cache: 'no-store' }), []);
  const data = report.data;
  return <div className="tp-stack">
    <Card title="Instance diagnostics">
      <div className="tp-stack">
        <p className="tp-description">Read the instance’s reported subsystem health. Configured is not the same as verified.</p>
        <div><Button tone="quiet" disabled={report.waiting} onClick={report.retry}>Refresh diagnostics</Button></div>
        <LoadState {...report} />
        {data ? <dl className="aow-metrics">{([
          ['Instance', data.instanceId], ['Version', data.version], ['Runtime', data.node], ['Overall state', data.overall && friendly(data.overall)],
        ] as const).map(([label, value]) => value ? <div key={label}><dt>{label}</dt><dd>{value}</dd></div> : null)}
          {data.generatedAt ? <div><dt>Checked</dt><dd><DateLabel value={data.generatedAt} /></dd></div> : null}
        </dl> : null}
      </div>
    </Card>
    {data ? <Card title="Subsystems">
      {Object.keys(data.subsystems || {}).length === 0 ? <p className="tp-description">No subsystem checks were returned.</p> : null}
      <div className="tp-stack">{Object.entries(data.subsystems || {}).map(([name, row]) => {
        const detail = entry(row.detail);
        const facts = diagnosticDetails.flatMap(key => typeof detail[key] === 'number' || typeof detail[key] === 'boolean'
          || (['provider','mode','dialect'].includes(key) && typeof detail[key] === 'string' && /^[a-z0-9_-]+$/i.test(detail[key]))
          ? [[key, String(detail[key])]] : []);
        return <section className="aow-sheet" key={name}><header className="aow-section">
          <h3>{friendly(name)}</h3><span className="aow-tag" data-state={row.state === 'healthy' ? 'ready' : 'attention'}>{friendly(row.state || 'unknown')}</span>
        </header><div className="aow-content">
          {facts.length ? <dl className="aow-metrics">{facts.map(([key, value]) => <div key={key}><dt>{friendly(key || '')}</dt><dd>{value}</dd></div>)}</dl> : null}
          {detail.error ? <p className="tp-description">This check returned an error. Check the instance’s server logs for details.</p>
            : typeof row.detail === 'string' || typeof detail.note === 'string' || Array.isArray(detail.problems)
              ? <p className="tp-description">This check includes additional detail in the server’s diagnostics.</p> : null}
        </div></section>;
      })}</div>
    </Card> : null}
  </div>;
}

const findSwitch = (categories: { settings: Setting[] }[]) => categories.flatMap(category => category.settings).find(setting => setting.key === 'continuum.enabled');

export function AdminContinuumTools({ onChanged }: { onChanged: () => void }) {
  // Retain only the switch metadata, never the full instance catalogue.
  const setting = useRead(async signal => findSwitch((await api.settings(signal)).categories) || null, []);
  const [dialog, setDialog] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const enabled = setting.data?.value === true;
  async function save() {
    if (busy || dialog === null || !setting.data || setting.data.locked) return;
    setBusy(true); setFeedback(null);
    try {
      await api.saveSetting(setting.data.key, dialog, true);
      setFeedback({ ok: true, text: dialog ? 'Continuum enabled.' : 'Continuum disabled.' });
      setDialog(null); setting.retry(); onChanged();
    } catch (error) { setFeedback({ ok: false, text: readable(error) }); }
    finally { setBusy(false); }
  }
  return <Card title="Federation switch">
    <LoadState {...setting} empty={!setting.waiting && !setting.error && !setting.data ? 'This instance does not report a federation setting.' : undefined} />
    {setting.data ? <div className="tp-stack">
      <p>Continuum is {enabled ? 'on' : 'off'}.</p>
      <p className="tp-description">Only trusted peers exchange signed events. When switched off, this instance stops exchanging federation events.</p>
      {setting.data.locked ? <p className="tp-description">The deployment controls this setting.</p>
        : <div><Button tone="quiet" onClick={() => { setFeedback(null); setDialog(!enabled); }}>{enabled ? 'Disable Continuum' : 'Enable Continuum'}</Button></div>}
    </div> : null}
    {feedback && dialog === null ? <Notice tone={feedback.ok ? 'good' : 'bad'}>{feedback.text}</Notice> : null}
    {dialog !== null ? <Dialog open title={dialog ? 'Enable Continuum?' : 'Disable Continuum?'} onClose={() => { if (!busy) setDialog(null); }}>
      <div className="tp-stack">
        <p>{dialog ? 'This publishes the instance’s federation identity and permits signed exchanges with trusted peers.'
          : 'This stops federation exchanges with linked peers. The existing peer records are not deleted.'}</p>
        {feedback ? <Notice tone="bad">{feedback.text}</Notice> : null}
        <div className="tp-actions"><Button tone="quiet" disabled={busy} onClick={() => setDialog(null)}>Cancel</Button>
          <Button disabled={busy} onClick={() => void save()}>{busy ? 'Saving…' : dialog ? 'Confirm enable' : 'Confirm disable'}</Button></div>
      </div>
    </Dialog> : null}
  </Card>;
}

const communityActions = {
  day: { label: 'Suspend for one day', path: 'suspend', detail: 'Members lose access for 24 hours.', done: 'Community suspended for 24 hours.' },
  indefinitely: { label: 'Suspend indefinitely', path: 'suspend', detail: 'Members lose access until an authorized administrator lifts the suspension.', done: 'Community suspended.' },
  lift: { label: 'Lift suspension', path: 'lift', detail: 'Ends the current suspension and restores community access.', done: 'Community suspension lifted.' },
  remove: { label: 'Remove community', path: 'remove', detail: 'The community goes offline and can come back only through a deliberate restoration.', done: 'Community removed.' },
  restore: { label: 'Restore community', path: 'restore', detail: 'Restores access to the previously removed community.', done: 'Community restored.' },
} as const;
type CommunityAction = keyof typeof communityActions;

export function AdminCommunityEnforcement({ id, label, response, identity, onSaved }: {
  id: string; label: string; response: unknown; identity: PlatformIdentity; onSaved: (text: string) => void;
}) {
  const [action, setAction] = useState<CommunityAction | null>(null);
  const [reason, setReason] = useState('');
  const [confirmRemoval, setConfirmRemoval] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const state = entry(entry(response).enforcement);
  const server = entry(entry(response).server);
  const removed = Boolean(state.deletedAt || server.deleted_at || state.state === 'removed');
  const suspended = !removed && state.state === 'suspended'
    && (typeof state.expiresAt !== 'string' || Date.parse(state.expiresAt) > Date.now());
  const canEnforce = allowed(identity, 'platform.communities.enforce');
  const canRestore = allowed(identity, 'platform.communities.restore');
  const choices: CommunityAction[] = [
    ...(canEnforce && !removed ? ['day', 'indefinitely', 'remove'] as const : []),
    ...(canRestore && suspended ? ['lift'] as const : []),
    ...(canRestore && removed ? ['restore'] as const : []),
  ];
  if (!choices.length) return null;
  function choose(next: CommunityAction) { setAction(next); setReason(''); setConfirmRemoval(false); setError(''); }
  async function apply(event: FormEvent) {
    event.preventDefault();
    if (!action || !choices.includes(action) || !reason.trim() || reason.trim().length > 2000 || busy || (action === 'remove' && !confirmRemoval)) return;
    const plan = communityActions[action];
    setBusy(true); setError('');
    try {
      await request('POST', '/api/admin/servers/' + encodeURIComponent(id) + '/' + plan.path, { body: {
        reason: reason.trim(), ...(action === 'day' ? { expiresInHours: 24 } : {}), ...(action === 'remove' ? { confirm: true } : {}),
      } });
      setAction(null); onSaved(plan.done);
    } catch (failure) { setError(readable(failure)); }
    finally { setBusy(false); }
  }
  return <Card title="Community enforcement">
    <div className="tp-actions">
      {choices.map(next => <Button key={next} tone={next === 'remove' ? 'danger' : 'quiet'} onClick={() => choose(next)}>{communityActions[next].label}</Button>)}
    </div>
    {action ? <Dialog open title={communityActions[action].label + ': ' + label} onClose={() => { if (!busy) setAction(null); }}>
      <form className="tp-stack" onSubmit={event => void apply(event)}>
        <p>{communityActions[action].detail}</p>
        <label className="tp-field">Reason<textarea className="ui-input" value={reason} onChange={event => setReason(event.currentTarget.value)}
          maxLength={2000} required disabled={busy} /></label>
        {action === 'remove' ? <label className="tb-inline-field"><input type="checkbox" checked={confirmRemoval} disabled={busy}
          onChange={event => setConfirmRemoval(event.currentTarget.checked)} /> I confirm removal of this community.</label> : null}
        {error ? <Notice tone="bad">{error}</Notice> : null}
        <div className="tp-actions"><Button tone="quiet" disabled={busy} onClick={() => setAction(null)}>Cancel</Button>
          <Button tone={action === 'remove' ? 'danger' : 'primary'} type="submit"
            disabled={busy || !reason.trim() || (action === 'remove' && !confirmRemoval)}>{busy ? 'Saving…' : 'Confirm ' + communityActions[action].label.toLowerCase()}</Button></div>
      </form>
    </Dialog> : null}
  </Card>;
}
