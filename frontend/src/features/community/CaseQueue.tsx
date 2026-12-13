import { useState, type FormEvent } from 'react';
import { request } from '../../platform/api';
import { Button, Notice } from '../../ui/primitives';
import { DateLabel, LoadState, readable, useRead } from '../../screens/PageDirectory';
import { permissionName } from './RoleEditor';

type Queue = 'reports' | 'cases' | 'appeals';
interface Entry {
  id: string; status: string; title?: string; reason?: string; summary?: string; description?: string; targetType?: string;
  userDisplay?: string; userName?: string; createdAt?: string; created_at?: string;
  notes?: { id: string; body: string; authorName?: string }[];
  case?: { notes?: Entry['notes'] } | null;
  decisionNote?: string; actionReason?: string; noteCount?: number;
}
const stages = ['OPEN', 'UNDER_REVIEW', 'ASSIGNED', 'ESCALATED', 'RESOLVED', 'DISMISSED'];
const count = 30;
const queuePath = (server: string, queue: Queue, selected = '') => '/api/servers/' + encodeURIComponent(server)
  + '/moderation/' + queue + (selected ? '/' + encodeURIComponent(selected) : '');
const labelOf = (row: Entry) => row.title || row.reason || row.userDisplay || row.userName || 'Moderation record';

export function CaseQueue({ server, queue }: { server: string; queue: Queue }) {
  const [offset, setOffset] = useState(0);
  const [selected, setSelected] = useState('');
  const [filter, setFilter] = useState('');
  const inputStatuses = queue === 'appeals' ? ['OPEN', 'UNDER_REVIEW', 'APPROVED', 'DENIED'] : stages;
  const list = useRead((signal) => request<Entry[]>('GET', queuePath(server, queue) + '?' +
    new URLSearchParams({ ...(filter ? { status: filter } : {}), limit: String(queue === 'appeals' ? 100 : count), offset: String(offset) }), { signal }),
  [server, queue, filter, offset]);
  return <section className="tp-stack" aria-label={permissionName(queue)}>
    {selected ? <QueueEntry key={selected} server={server} queue={queue} id={selected}
      back={() => { setSelected(''); list.retry(); }} /> : <>
      <label className="tp-field">Filter by status<select aria-label="Filter by status" className="ui-input" value={filter}
        onChange={(event) => { setFilter(event.currentTarget.value); setOffset(0); }}>
        <option value="">All statuses</option>
        {inputStatuses.map((status) => <option value={status} key={status}>{permissionName(status)}</option>)}
      </select></label>
      {queue === 'appeals' ? <p className="tp-meta">Up to 100 most recent appeals for this status.</p> : null}
      <LoadState waiting={list.waiting} error={list.error} retry={list.retry}
        empty={list.data?.length === 0 ? 'No entries match this view.' : undefined} />
      {list.data?.length ? <ul className="tp-result-list">
        {list.data.map(row => <li className="tp-result" key={row.id}><div className="tp-result-body">
          <strong>{labelOf(row)}</strong><p className="tp-meta">{permissionName(row.status)} · <DateLabel value={row.createdAt || row.created_at} /></p>
        </div><Button tone="quiet" onClick={() => setSelected(row.id)} aria-label={'Review ' + labelOf(row)}>Review</Button></li>)}
      </ul> : null}
      {queue !== 'appeals' && (offset > 0 || (list.data?.length ?? 0) === count) ? <div className="tp-pager">
        <Button tone="quiet" disabled={list.waiting || !offset} onClick={() => setOffset(value => value - count)}>Previous</Button>
        <span>Page {Math.floor(offset / count) + 1}</span><Button tone="quiet" disabled={list.waiting || (list.data?.length ?? 0) < count}
          onClick={() => setOffset(value => value + count)}>Next</Button>
      </div> : null}
    </>}
  </section>;
}

function QueueEntry({ server, queue, id, back }: { server: string; queue: Queue; id: string; back: () => void }) {
  const path = queuePath(server, queue, id);
  const details = useRead((signal) => request<Entry>('GET', path, { signal }), [server, queue, id]);
  const [stage, setStage] = useState('');
  const [note, setNote] = useState('');
  const [decision, setDecision] = useState<'APPROVED' | 'DENIED' | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; message: string } | null>(null);
  const row = details.data;
  const canDecide = row && queue === 'appeals' && !['APPROVED', 'DENIED'].includes(row.status);
  async function mutate(method: 'POST' | 'PATCH', endpoint: string, body: Record<string, string>, message: string) {
    if (busy) return;
    setBusy(true); setFeedback(null);
    try {
      await request(method, endpoint, { body });
      setStage(''); setNote(''); setDecision(null); setFeedback({ ok: true, message }); details.retry();
    } catch (error) { setFeedback({ ok: false, message: readable(error) }); }
    finally { setBusy(false); }
  }
  function save(event: FormEvent) {
    event.preventDefault();
    if (decision && canDecide && (decision === 'APPROVED' || note.trim())) {
      void mutate('PATCH', path, { decision, note: note.trim() }, 'Appeal decision saved.');
    } else if (stage && row && stage !== row.status) {
      void mutate('PATCH', path, { status: stage, ...(note.trim() ? { note: note.trim() } : {}) }, 'Status saved.');
    } else if (note.trim() && queue !== 'appeals') {
      void mutate('POST', path + '/notes', { body: note.trim() }, 'Note added.');
    }
  }
  return <div className="tp-stack">
    <div><Button tone="quiet" disabled={busy} onClick={back}>Back to queue</Button></div>
    <LoadState waiting={details.waiting} error={details.error} retry={details.retry} />
    {feedback ? <Notice tone={feedback.ok ? 'good' : 'bad'}>{feedback.message}</Notice> : null}
    {row ? <>
      <h3>{labelOf(row)}</h3>
      <p className="tp-meta">Status: {permissionName(row.status)} · <DateLabel value={row.createdAt || row.created_at} /></p>
      {row.description || row.summary ? <p className="tp-description">{row.description || row.summary}</p> : null}
      {row.actionReason ? <p className="tp-description">Action reason: {row.actionReason}</p> : null}
      {row.decisionNote ? <p className="tp-description">Decision note: {row.decisionNote}</p> : null}
      {(row.notes || row.case?.notes)?.length ? <ul className="tp-result-list">{(row.notes || row.case?.notes)?.map(entry => <li key={entry.id} className="tp-result">
        <p>{entry.authorName ? entry.authorName + ': ' : ''}{entry.body}</p>
      </li>)}</ul> : null}
      {queue !== 'appeals' || canDecide ? <form className="tp-stack" onSubmit={save}>
        {decision ? <Notice>{decision === 'APPROVED' ? 'Approving lifts the original action where supported.' : 'Denying keeps the original action in place.'}</Notice>
          : <label className="tp-field">Update status<select aria-label="Update status" className="ui-input" value={stage || row.status}
            disabled={busy} onChange={(event) => setStage(event.currentTarget.value)}>
            {(queue === 'appeals' ? ['OPEN', 'UNDER_REVIEW'] : stages).map((value) => <option value={value} key={value}>{permissionName(value)}</option>)}
          </select></label>}
        {queue !== 'appeals' || decision ? <label className="tp-field">{decision ? 'Decision note' : 'Staff note'}
          <textarea className="ui-input" value={note} maxLength={4000} disabled={busy} required={decision === 'DENIED'}
            onChange={(event) => setNote(event.currentTarget.value)} />
        </label> : null}
        <div className="tp-actions">
          <Button type="submit" disabled={busy || (decision === 'DENIED' && !note.trim()) ||
            (!decision && (!stage || stage === row.status) && (queue === 'appeals' || !note.trim()))}>
            {decision ? 'Confirm decision' : stage && stage !== row.status || queue === 'appeals' ? 'Save status' : 'Add staff note'}
          </Button>
          {canDecide ? decision ? <Button tone="quiet" disabled={busy} onClick={() => setDecision(null)}>Cancel decision</Button> : <>
            <Button tone="quiet" disabled={busy} onClick={() => { setDecision('APPROVED'); setNote(''); }}>Approve appeal</Button>
            <Button tone="quiet" disabled={busy} onClick={() => { setDecision('DENIED'); setNote(''); }}>Deny appeal</Button>
          </> : null}
        </div>
      </form> : null}
    </> : null}
  </div>;
}
