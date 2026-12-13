import { useId, useState, type FormEvent } from 'react';
import { communityRoute } from '../platform/pagesApi';
import { navigate } from '../platform/router';
import { WorkspaceApi, safeWorkspaceLink, visibleInWorkspace, workspaceRoute, type EventInput, type Rsvp, type WorkspaceEvent } from '../platform/workspaceApi';
import { Link } from '../ui/Link';
import { Button, Card, Notice } from '../ui/primitives';
import { PageLink, useRead } from './PageDirectory';
import { WorkspaceFieldError, WorkspaceReadState, WorkspaceLayout, useWorkspaceAccess, useWorkspaceAction } from './WorkspaceLayout';

const statuses: ReadonlyArray<[Rsvp, string]> = [['going', 'Going'], ['maybe', 'Maybe'], ['declined', 'Not going']];
const pad = (n: number) => String(n).padStart(2, '0');
function localDate(value?: string) {
  const d = value ? new Date(value) : null;
  if (!d || Number.isNaN(d.valueOf())) return '';
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + 'T' + pad(d.getHours()) + ':' + pad(d.getMinutes());
}
export function localEventInstant(value: string) {
  const d = new Date(value);
  if (!value || Number.isNaN(d.valueOf()) || localDate(d.toISOString()) !== value.slice(0, 16)) {
    throw new Error('Choose a valid date and time in your local time zone.');
  }
  return d.toISOString();
}
function humanTime(value: string, zone: string) {
  const d = new Date(value);
  if (Number.isNaN(d.valueOf())) return 'Time not reported';
  try {
    return d.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short', timeZone: zone });
  } catch { return d.toLocaleString(); }
}
function EventForm({ initial, save, cancel }: {
  initial?: WorkspaceEvent; save: (input: EventInput) => Promise<void>; cancel: () => void;
}) {
  const [title, setTitle] = useState(initial?.title || '');
  const [description, setDescription] = useState(initial?.description || '');
  const [starts, setStarts] = useState(localDate(initial?.startsAt));
  const [ends, setEnds] = useState(localDate(initial?.endsAt));
  const [location, setLocation] = useState(initial?.locationUrl || '');
  const [capacity, setCapacity] = useState(initial?.capacity ? String(initial.capacity) : '');
  const [visibility, setVisibility] = useState<EventInput['attendanceVisibility']>(initial?.attendanceVisibility || 'members');
  const action = useWorkspaceAction();
  const fields = useId();
  const field = (name: string) => {
    const id = fields + name;
    return { id, 'aria-invalid': action.invalid === id || undefined, 'aria-describedby': action.invalid === id ? id + '-problem' : undefined };
  };
  const localZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

  function submit(e: FormEvent) {
    e.preventDefault();
    void action.run(async () => {
      const startsAt = localEventInstant(starts);
      const endsAt = localEventInstant(ends);
      if (new Date(endsAt) <= new Date(startsAt)) throw new WorkspaceFieldError('Enter an end time after the start time.', fields + 'ends');
      const locationUrl = location.trim() ? safeWorkspaceLink(location.trim()) : null;
      if (location.trim() && (!locationUrl || !/^https?:\/\//i.test(locationUrl))) throw new WorkspaceFieldError('Enter an HTTP or HTTPS location URL.', fields + 'location');
      await save({ title: title.trim(), description: description.trim(), startsAt, endsAt,
        timezone: initial?.timezone || localZone, locationUrl, capacity: capacity ? Number(capacity) : null, attendanceVisibility: visibility });
    });
  }
  return <form className="tp-stack" onSubmit={submit} aria-busy={action.busy}>
    {action.feedback}
    <label className="tp-field">Event title<input className="ui-input" value={title} required maxLength={255}
      onChange={(e) => setTitle(e.currentTarget.value)} /></label>
    <label className="tp-field">Description<textarea className="ui-input" rows={3} value={description} maxLength={10000}
      onChange={(e) => setDescription(e.currentTarget.value)} /></label>
    <p className="tp-meta">Enter times in your device’s time zone: {localZone}.</p>
    <div className="tp-form-row">
      <label className="tp-field">Starts<input className="ui-input" type="datetime-local" value={starts} required
        onChange={(e) => setStarts(e.currentTarget.value)} /></label>
      <label className="tp-field">Ends<input className="ui-input" type="datetime-local" value={ends} {...field('ends')} required
        onChange={(e) => setEnds(e.currentTarget.value)} /></label>
    </div>
    <div className="tp-form-row">
      <label className="tp-field">Location link (optional)<input className="ui-input" type="url" value={location} {...field('location')}
        onChange={(e) => setLocation(e.currentTarget.value)} /></label>
      <label className="tp-field tp-field--short">Capacity (optional)<input className="ui-input" type="number" value={capacity}
        min={1} step={1} onChange={(e) => setCapacity(e.currentTarget.value)} /></label>
    </div>
    <label className="tp-field">Who can see attendee names?
      <select className="ui-input" value={visibility} onChange={(e) => setVisibility(e.currentTarget.value === 'organisers' ? 'organisers' : 'members')}>
        <option value="members">Community members</option><option value="organisers">Organizers only</option>
      </select>
    </label>
    <div className="tp-actions"><Button tone="quiet" disabled={action.busy} onClick={cancel}>Cancel</Button>
      <Button type="submit" disabled={action.busy || !title.trim()}>{action.busy ? 'Saving…' : initial ? 'Save changes' : 'Create event'}</Button></div>
  </form>;
}

export function WorkspaceEvents({ server, item, viewerId }: { server: string; item?: string; viewerId: string }) {
  return item ? <EventDetail key={item} server={server} item={item} viewerId={viewerId} /> : <EventList server={server} />;
}
function EventList({ server }: { server: string }) {
  const { can } = useWorkspaceAccess(server);
  const [adding, setAdding] = useState(false);
  const events = useRead(async (signal) => {
    const spaces = await WorkspaceApi.spaces(server, signal);
    return (await WorkspaceApi.events(server, signal)).filter((row) => visibleInWorkspace(row, spaces));
  }, [server]);
  const upcoming = events.data?.filter((row) => new Date(row.endsAt).valueOf() > Date.now()) || [];
  const past = events.data?.filter((row) => new Date(row.endsAt).valueOf() <= Date.now()).reverse() || [];
  const rows = (items: WorkspaceEvent[]) => <ul className="tp-result-list">
    {items.map((row) => <li className="tp-result" key={row.id}><div className="tp-result-body">
      <Link to={workspaceRoute(server, 'events', row.id)} className="tb-list-link"><strong>{row.title}</strong></Link>
      <span className="tp-meta">{humanTime(row.startsAt, row.timezone)} · {row.timezone}</span>
    </div></li>)}
  </ul>;
  return <WorkspaceLayout server={server} area="events" title="Events" summary="Find a community event and let organizers know if you can join."
    actions={can('MANAGE_CHANNELS') && !adding ? <Button onClick={() => setAdding(true)}>New event</Button> : null}>
    {adding ? <Card title="New event"><EventForm cancel={() => setAdding(false)} save={async (input) => {
      const row = await WorkspaceApi.saveEvent(server, null, input);
      navigate(workspaceRoute(server, 'events', row.id));
    }} /></Card> : null}
    <Card title="Upcoming">
      <WorkspaceReadState skeleton="rows" waiting={(events.waiting) && 'Loading events…'} error={events.error} retry={events.retry}
        empty={events.data && upcoming.length === 0 ? 'No upcoming events.' : undefined} />
      {upcoming.length ? rows(upcoming) : null}
    </Card>
    {past.length ? <Card title="Past events">{rows(past)}</Card> : null}
  </WorkspaceLayout>;
}
function EventDetail({ server, item, viewerId }: { server: string; item: string; viewerId: string }) {
  const { can } = useWorkspaceAccess(server);
  const [editing, setEditing] = useState(false);
  const [posted, setPosted] = useState<Rsvp | null>(null);
  const action = useWorkspaceAction();
  const event = useRead(async (signal) => {
    const spaces = await WorkspaceApi.spaces(server, signal);
    const value = await WorkspaceApi.event(server, item, signal);
    if (!visibleInWorkspace(value, spaces)) throw new Error('This event is not available.');
    return value;
  }, [server, item]);
  const row = event.data;
  const attendance = useRead((signal) => row ? WorkspaceApi.attendance(server, item, signal) : Promise.resolve(null),
    [server, item, !!row]);
  const details = attendance.data;
  const ownStatus = details?.attendees.find((entry) => entry.userId === viewerId)?.status || posted;
  const location = safeWorkspaceLink(row?.locationUrl);
  return <WorkspaceLayout area="events" server={server} title={row?.title || 'Event'}
    summary={row ? humanTime(row.startsAt, row.timezone) + ' · ' + row.timezone : 'Community event'}
    actions={row && can('MANAGE_CHANNELS') && !editing ? <Button onClick={() => setEditing(true)}>Edit event</Button> : null}>
    <WorkspaceReadState waiting={event.waiting} error={event.error} retry={event.retry} />
    {row ? editing ? <Card title="Edit event"><EventForm initial={row} cancel={() => setEditing(false)} save={async (input) => {
      await WorkspaceApi.saveEvent(server, item, input);
      setEditing(false); event.retry(); attendance.retry();
    }} /></Card> : <Card title="Event details">
      <dl className="tp-facts"><div><dt>Starts</dt><dd>{humanTime(row.startsAt, row.timezone)}</dd></div>
        <div><dt>Ends</dt><dd>{humanTime(row.endsAt, row.timezone)}</dd></div>
        <div><dt>Time zone</dt><dd>{row.timezone}</dd></div></dl>
      {row.description ? <p className="tp-description">{row.description}</p> : null}
      <div className="tp-actions">{location && /^https?:\/\//i.test(location)
        ? <a href={location} className="ui-button ui-button--quiet tp-link" target="_blank" rel="noopener noreferrer">Open location</a> : null}
        {row.voiceChannelId ? <PageLink to={communityRoute(server, row.voiceChannelId)}>Open voice room</PageLink> : null}</div>
    </Card> : null}
    {row ? <Card title="Attendance">
      <WorkspaceReadState waiting={attendance.waiting} error={attendance.error} retry={attendance.retry} />
      {details ? <>
        <dl className="tp-facts">{statuses.map(([id, label]) => <div key={id}><dt>{label}</dt><dd>{details.counts[id] || 0}</dd></div>)}</dl>
        {details.capacity ? <p className="tp-meta">Capacity: {details.capacity}</p> : null}
        {details.attendees.length ? <ul className="tp-result-list">{details.attendees.map((person) => <li className="tp-result" key={person.userId}>
          <div className="tp-result-body"><Link to={'/users/' + encodeURIComponent(person.userId)} className="tb-list-link">{person.displayName}</Link>
            <span className="tp-meta">{statuses.find(([id]) => id === person.status)?.[1]}</span></div>
        </li>)}</ul> : details.attendanceVisibility === 'organisers' ? <p className="tp-meta">Only organizers can see attendee names.</p> : null}
      </> : null}
      {can('SEND_MESSAGES') && new Date(row.endsAt).valueOf() > Date.now() ? <>
        {ownStatus ? <Notice>Your response: {statuses.find(([id]) => id === ownStatus)?.[1]}.</Notice> : null}
        <div className="tp-actions" aria-label="Your RSVP">
          {statuses.map(([id, label]) => <Button key={id} tone={id === ownStatus ? 'primary' : 'quiet'}
            disabled={action.busy} aria-pressed={id === ownStatus} onClick={() => void action.run(async () => {
              const result = await WorkspaceApi.rsvp(server, item, id);
              setPosted(result.status);
              attendance.retry();
            }, 'Response saved.')}>{label}</Button>)}
        </div>
      </> : null}
      {action.feedback}
    </Card> : null}
  </WorkspaceLayout>;
}
