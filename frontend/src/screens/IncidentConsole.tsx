import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ApiError } from '../platform/api';
import { adminRoute } from '../platform/platformAdminApi';
import { INCIDENT_STATUSES, incidentsApi, type IncidentKind, type IncidentRow, type IncidentStatus, type NewIncident } from '../platform/incidentsApi';
import { Button, Card, Notice } from '../ui/primitives';
import { Dialog } from '../ui/overlays';
import { LoadState, PageLink, readable, useRead } from './PageDirectory';
import './platform-admin.css';
import './admin-publishing.css';

function capitalize(value: string) { return value.charAt(0).toUpperCase() + value.slice(1); }
function IncidentTime({ value }: { value?: string | null }) {
  if (!value) return null;
  const time = new Date(value);
  return Number.isNaN(time.getTime()) ? null : <time dateTime={time.toISOString()}>{time.toLocaleString()}</time>;
}
function IncidentContent({ incident }: { incident: IncidentRow }) {
  return <>
    <p className="tp-meta">{capitalize(incident.status)} · <IncidentTime value={incident.scheduledFor || incident.startedAt} /></p>
    <p className="tp-description ta-text">{incident.summary}</p>
    {incident.body ? <p className="ta-text">{incident.body}</p> : null}
  </>;
}

export function PublicIncidentTimeline() {
  const timeline = useRead(incidentsApi.status, []);
  return <>
    <LoadState waiting={timeline.waiting && 'Reading the incident timeline…'} error={timeline.error} retry={timeline.retry} />
    {timeline.data ? <>
      <Card title="Incidents">
        <p className="tp-meta">{timeline.data.summary}</p>
        <ul className="ta-history">{timeline.data.incidents.map(incident => <li key={incident.id}>
          <strong>{incident.title}</strong><IncidentContent incident={incident} />
        </li>)}</ul>
      </Card>
      <Card title="Planned maintenance">
        {timeline.data.maintenance.length === 0 ? <LoadState empty="No maintenance notices have been recorded." /> : null}
        <ul className="ta-history">{timeline.data.maintenance.map(incident => <li key={incident.id}>
          <strong>{incident.title}</strong><IncidentContent incident={incident} />
        </li>)}</ul>
      </Card>
    </> : null}
  </>;
}

export function IncidentConsole({ item }: { item?: string }) {
  return item ? <IncidentDetail key={item} item={item} /> : <IncidentInventory />;
}

function IncidentInventory() {
  const timeline = useRead(incidentsApi.list, []);
  const [filter, setFilter] = useState<'all' | 'incident' | 'maintenance'>('all');
  const disabled = timeline.error && /not published/i.test(timeline.error);
  const filtered = timeline.data?.filter(notice => filter === 'all' || filter === notice.kind);
  return <div className="tap-workflow">
    <Card title="Incident and maintenance timeline">
      <div className="tap-workflow">
        <p className="tap-help">Post incidents and maintenance notices, or update an existing notice as work progresses.</p>
        <div className="tap-actions">
          <PageLink to={adminRoute('incidents', 'new')}>New notice</PageLink>
          <PageLink to="/status">View public status</PageLink>
        </div>
        {disabled ? <Notice tone="info">The public status timeline is disabled. The backend does not provide an administrative list while it is disabled.</Notice>
          : <LoadState waiting={timeline.waiting} error={timeline.error} retry={timeline.retry}
            empty={timeline.data?.length === 0 ? 'No operational notices recorded.' : undefined} />}
        {timeline.data?.length ? <>
          <div className="tap-actions" role="group" aria-label="Filter notices">
            {([['all', 'All notices'], ['incident', 'Incidents'], ['maintenance', 'Maintenance']] as const).map(([value, label]) =>
              <Button key={value} type="button" tone={filter === value ? 'primary' : 'quiet'} aria-pressed={filter === value} onClick={() => setFilter(value)}>{label}</Button>)}
          </div>
          {filtered?.length ? <ul className="tap-list">{filtered.map(incident => <li className="tap-revision tap-workflow" key={incident.id}>
            <div className="tap-bar">
              <strong className="ta-text">{incident.title}</strong>
              <span className="tap-chip">{capitalize(incident.status)}</span>
            </div>
            <small>{incident.kind === 'maintenance' ? 'Maintenance' : 'Incident'} · <IncidentTime value={incident.scheduledFor || incident.startedAt} /></small>
            <p className="ta-text">{incident.summary}</p>
            {incident.body ? <details><summary>Notice details</summary><p className="ta-text">{incident.body}</p></details> : null}
            <div><PageLink to={adminRoute('incidents', incident.id)}>Edit {incident.title}</PageLink></div>
          </li>)}</ul> : <LoadState empty="No notices in this category." />}
        </> : null}
      </div>
    </Card>
  </div>;
}

function IncidentDetail({ item }: { item: string }) {
  const detail = useRead(signal => item !== 'new' ? incidentsApi.get(item, signal) : Promise.resolve(null), [item]);
  return <div className="tap-workflow">
    <div><PageLink to={adminRoute('incidents')}>Back to incident timeline</PageLink></div>
    {item === 'new' ? <IncidentForm /> : <>
      <LoadState waiting={detail.waiting} error={detail.error} retry={detail.retry} />
      {detail.data ? <IncidentForm key={detail.data.id} initial={detail.data} /> : null}
    </>}
  </div>;
}

function IncidentForm({ initial }: { initial?: IncidentRow }) {
  const [saved, setSaved] = useState(initial);
  const [kind, setKind] = useState<IncidentKind>(initial?.kind || 'incident');
  const [status, setStatus] = useState<IncidentStatus>(initial?.status || 'investigating');
  const [title, setTitle] = useState(initial?.title || '');
  const [summary, setSummary] = useState(initial?.summary || '');
  const [body, setBody] = useState(initial?.body || '');
  const [schedule, setSchedule] = useState('');
  const [confirm, setConfirm] = useState<NewIncident | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'your local time';
  const [discard, setDiscard] = useState(false);
  const dirty = title !== (saved?.title || '') || summary !== (saved?.summary || '') || body !== (saved?.body || '')
    || status !== (saved?.status || 'investigating') || (!saved && (kind !== 'incident' || !!schedule));
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = true; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
  function reset() {
    setKind(saved?.kind || 'incident'); setStatus(saved?.status || 'investigating');
    setTitle(saved?.title || ''); setSummary(saved?.summary || ''); setBody(saved?.body || ''); setSchedule('');
    setDiscard(false); setError(''); setFeedback('Unsaved edits discarded.');
  }
  function review(event: FormEvent) {
    event.preventDefault();
    if (busyRef.current || !dirty || !title.trim() || !summary.trim()) return;
    let scheduledFor: string | undefined;
    if (!saved && kind === 'maintenance') {
      const parsed = new Date(schedule);
      if (!Number.isFinite(parsed.getTime())) { setError('Enter a valid maintenance date and time.'); return; }
      scheduledFor = parsed.toISOString();
    }
    setError(''); setFeedback('');
    setConfirm({ kind, status, title: title.trim(), summary: summary.trim(), body: body.trim(), ...(scheduledFor ? { scheduledFor } : {}) });
  }
  async function submit() {
    if (busyRef.current || !confirm) return;
    busyRef.current = true;
    setBusy(true); setError('');
    try {
      const fields = { title: confirm.title, status: confirm.status, summary: confirm.summary, body: confirm.body };
      const answer = saved ? await incidentsApi.update(saved.id, fields) : await incidentsApi.create(confirm);
      setSaved(answer); setConfirm(null);
      setTitle(answer.title); setSummary(answer.summary); setStatus(answer.status); setBody(answer.body || '');
      setFeedback(saved ? 'Notice updated.' : 'Notice posted.');
    } catch (e) {
      setError(e instanceof ApiError && e.status === 403 ? 'Only platform administrators can post or change notices.' : readable(e));
    } finally { busyRef.current = false; setBusy(false); }
  }
  return <>
    <div className="tap-grid">
      <Card title={saved ? 'Edit operational notice' : 'New operational notice'}>
        <form className="tap-workflow" onSubmit={review}>
          <div className="tap-form-columns">
            {!saved ? <label className="tp-field">Notice type<select className="ui-input" value={kind} onChange={event => {
              const value = event.target.value as IncidentKind;
              setKind(value); setStatus(value === 'maintenance' ? 'scheduled' : 'investigating');
            }}><option value="incident">Incident</option><option value="maintenance">Planned maintenance</option></select></label> : null}
            <label className="tp-field">Status<select className="ui-input" value={status} onChange={event => setStatus(event.target.value as IncidentStatus)}>
              {INCIDENT_STATUSES.filter(option => option !== 'scheduled' || kind === 'maintenance' || status === option)
                .map(option => <option key={option} value={option}>{capitalize(option)}</option>)}
            </select></label>
          </div>
          {!saved && kind === 'maintenance' ? <label className="tp-field">Scheduled for ({timezone})
            <input required type="datetime-local" className="ui-input" value={schedule} onChange={event => setSchedule(event.target.value)} />
          </label> : null}
          <label className="tp-field">Title<input className="ui-input" required maxLength={128} value={title}
            onChange={event => setTitle(event.target.value)} /></label>
          <label className="tp-field">Public summary<textarea className="ui-input" required rows={3} maxLength={4000} value={summary}
            onChange={event => setSummary(event.target.value)} /></label>
          <label className="tp-field">Public details (optional)<textarea className="ui-input" rows={5} maxLength={4000} value={body}
            onChange={event => setBody(event.target.value)} /></label>
          {!confirm && error ? <Notice tone="bad">{error}</Notice> : null}
          {feedback && !dirty ? <Notice tone="good">{feedback}</Notice> : null}
          <div className="tap-actions">
            <Button type="submit" disabled={!dirty || !title.trim() || !summary.trim() || busy}>Review {saved ? 'changes' : 'notice'}</Button>
            <Button type="button" tone="quiet" disabled={!dirty || busy} onClick={() => setDiscard(true)}>Discard edits</Button>
          </div>
        </form>
      </Card>
      <aside aria-label="Notice publication guidance">
        <Card title="Public status">
          <div className="tap-workflow">
            <span className="tap-chip">{dirty ? 'Unsaved edits' : saved ? capitalize(saved.status) : 'Not posted'}</span>
            {saved ? <dl className="tap-facts">
              <div><dt>Notice type</dt><dd>{saved.kind === 'maintenance' ? 'Maintenance' : 'Incident'}</dd></div>
              <div><dt>{saved.scheduledFor ? 'Scheduled for' : 'Started'}</dt><dd><IncidentTime value={saved.scheduledFor || saved.startedAt} /></dd></div>
              <div><dt>Last updated</dt><dd><IncidentTime value={saved.updatedAt} /></dd></div>
              {saved.resolvedAt ? <div><dt>Resolved</dt><dd><IncidentTime value={saved.resolvedAt} /></dd></div> : null}
            </dl> : null}
            <p className="tap-help">Review the exact text before posting. Anyone can read it when the instance publishes its status timeline.</p>
            <div><PageLink to="/status">View public status</PageLink></div>
          </div>
        </Card>
      </aside>
    </div>
    {discard ? <Dialog open title="Discard unsaved edits?" description="This clears the changes in this form without changing the public timeline."
      onClose={() => setDiscard(false)} actions={<>
        <Button type="button" tone="quiet" onClick={() => setDiscard(false)}>Keep editing</Button>
        <Button type="button" onClick={reset}>Discard edits</Button>
      </>} /> : null}
    <Dialog open={confirm !== null} title={saved ? 'Update public notice?' : 'Post public notice?'}
      description="This text will be visible without sign-in when the instance publishes its status timeline."
      onClose={() => { if (!busy) { setConfirm(null); setError(''); } }}>
      {confirm ? <form className="tap-workflow" onSubmit={event => { event.preventDefault(); void submit(); }}>
        <strong className="ta-text">{confirm.title}</strong><p className="tp-meta">{capitalize(confirm.kind)} · {capitalize(confirm.status)}</p>
        {confirm.scheduledFor ? <p>Scheduled for <IncidentTime value={confirm.scheduledFor} /></p> : null}
        <p className="ta-text">{confirm.summary}</p>{confirm.body ? <p className="ta-text">{confirm.body}</p> : null}
        {error ? <Notice tone="bad">{error}</Notice> : null}
        <div className="tap-actions">
          <Button type="button" tone="quiet" disabled={busy} onClick={() => { setConfirm(null); setError(''); }}>Keep editing</Button>
          <Button type="submit" disabled={busy}>{busy ? 'Saving…' : saved ? 'Update notice' : 'Post notice'}</Button>
        </div>
      </form> : null}
    </Dialog>
  </>;
}
