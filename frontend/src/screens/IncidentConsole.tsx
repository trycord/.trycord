import { useId, useRef, useState, type FormEvent } from 'react';
import { ApiError } from '../platform/api';
import { adminRoute } from '../platform/platformAdminApi';
import { INCIDENT_STATUSES, incidentsApi, type IncidentKind, type IncidentRow, type IncidentStatus, type NewIncident } from '../platform/incidentsApi';
import { Button, Card, Notice } from '../ui/primitives';
import { Dialog } from '../ui/overlays';
import { LoadState, PageLink, readable, useRead } from './PageDirectory';
import './platform-admin.css';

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
  const timeline = useRead(signal => item ? Promise.resolve(null) : incidentsApi.list(signal), [item]);
  const detail = useRead(signal => item && item !== 'new' ? incidentsApi.get(item, signal) : Promise.resolve(null), [item]);
  const disabled = timeline.error && /not published/i.test(timeline.error);
  if (!item) return <>
    <div><PageLink to={adminRoute('incidents', 'new')}>New notice</PageLink></div>
    <Card title="Incident and maintenance timeline">
      {disabled ? <Notice tone="info">The public status timeline is disabled. The backend does not provide an administrative list while it is disabled.</Notice>
        : <LoadState waiting={timeline.waiting} error={timeline.error} retry={timeline.retry}
          empty={timeline.data?.length === 0 ? 'No operational notices recorded.' : undefined} />}
      {timeline.data?.length ? <ul className="ta-history">{timeline.data.map(incident => <li key={incident.id}>
        <strong className="ta-text">{incident.title}</strong><p className="tp-meta">{capitalize(incident.kind)}</p>
        <IncidentContent incident={incident} />
        <PageLink to={adminRoute('incidents', incident.id)}>Edit {incident.title}</PageLink>
      </li>)}</ul> : null}
    </Card>
  </>;
  return <>
    <div><PageLink to={adminRoute('incidents')}>Back to incident timeline</PageLink></div>
    {item === 'new' ? <IncidentForm /> : <>
      <LoadState waiting={detail.waiting} error={detail.error} retry={detail.retry} />
      {detail.data ? <IncidentForm key={detail.data.id} initial={detail.data} /> : null}
    </>}
  </>;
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
  const formId = useId();
  function review(event: FormEvent) {
    event.preventDefault();
    if (busyRef.current || !title.trim() || !summary.trim()) return;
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
  return <Card title={saved ? 'Edit operational notice' : 'New operational notice'}>
    <form className="ta-stack" onSubmit={review}>
      {!saved ? <label className="tp-field">Notice type<select className="ui-input" value={kind} onChange={event => {
        const value = event.target.value as IncidentKind;
        setKind(value); setStatus(value === 'maintenance' ? 'scheduled' : 'investigating');
      }}><option value="incident">Incident</option><option value="maintenance">Planned maintenance</option></select></label>
        : <p className="tp-meta">{capitalize(saved.kind)} · <IncidentTime value={saved.scheduledFor || saved.startedAt} /></p>}
      <label className="tp-field">Title<input className="ui-input" required maxLength={128} value={title}
        onChange={event => setTitle(event.target.value)} /></label>
      <label className="tp-field">Status<select className="ui-input" value={status} onChange={event => setStatus(event.target.value as IncidentStatus)}>
        {INCIDENT_STATUSES.filter(option => option !== 'scheduled' || kind === 'maintenance' || status === option)
          .map(option => <option key={option} value={option}>{capitalize(option)}</option>)}
      </select></label>
      {!saved && kind === 'maintenance' ? <label className="tp-field">Scheduled for ({timezone})
        <input required type="datetime-local" className="ui-input" value={schedule} onChange={event => setSchedule(event.target.value)} />
      </label> : null}
      <label className="tp-field">Public summary<textarea className="ui-input" required rows={3} maxLength={4000} value={summary}
        onChange={event => setSummary(event.target.value)} /></label>
      <label className="tp-field">Public details (optional)<textarea className="ui-input" rows={5} maxLength={4000} value={body}
        onChange={event => setBody(event.target.value)} /></label>
      {!confirm && error ? <Notice tone="bad">{error}</Notice> : null}
      {feedback ? <Notice tone="good">{feedback} <PageLink to="/status">View public status</PageLink></Notice> : null}
      <Button type="submit" disabled={!title.trim() || !summary.trim() || busy}>Review {saved ? 'changes' : 'notice'}</Button>
    </form>
    <Dialog open={confirm !== null} title={saved ? 'Update public notice?' : 'Post public notice?'}
      description="This text will be visible without sign-in when the instance publishes its status timeline."
      onClose={() => { if (!busy) { setConfirm(null); setError(''); } }}>
      {confirm ? <form id={formId} className="ta-stack" onSubmit={event => { event.preventDefault(); void submit(); }}>
        <strong className="ta-text">{confirm.title}</strong><p className="tp-meta">{capitalize(confirm.kind)} · {capitalize(confirm.status)}</p>
        {confirm.scheduledFor ? <p>Scheduled for <IncidentTime value={confirm.scheduledFor} /></p> : null}
        <p className="ta-text">{confirm.summary}</p>{confirm.body ? <p className="ta-text">{confirm.body}</p> : null}
        {error ? <Notice tone="bad">{error}</Notice> : null}
        <Button type="submit" disabled={busy}>{busy ? 'Saving…' : saved ? 'Update notice' : 'Post notice'}</Button>
      </form> : null}
    </Dialog>
  </Card>;
}
