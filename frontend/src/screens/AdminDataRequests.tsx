import { useState, type FormEvent } from 'react';
import { request } from '../platform/api';
import { Dialog } from '../ui/overlays';
import { Button, Card, Notice } from '../ui/primitives';
import { DateLabel, LoadState, readable, useRead } from './PageDirectory';

const base = '/api/admin/gdpr/requests';
type DataRequest = { id: string; username?: string; requestType?: string; status: string; requestedAt?: string };
type Action = 'approve' | 'reject' | 'process';
const statuses: Record<string, string> = {
  DELETION_REQUESTED: 'Awaiting review', UNDER_REVIEW: 'Approved for processing',
  DELETION_PROCESSING: 'Processing', DELETED: 'Processed', CANCELLED: 'Cancelled', REJECTED: 'Rejected',
};
const labels = { approve: 'Approve request', reject: 'Reject request', process: 'Process erasure' };

export function AdminDataRequests() {
  const [filter, setFilter] = useState('');
  const [pending, setPending] = useState<{ row: DataRequest; action: Action } | null>(null);
  const [reason, setReason] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; message: string } | null>(null);
  const list = useRead(async signal => {
    const rows = await request<DataRequest[]>('GET', base + '?' + new URLSearchParams({ limit: '50', ...(filter ? { status: filter } : {}) }),
      { signal, cache: 'no-store' });
    // Retain only the queue fields needed to identify and review a request.
    return rows.map(({ id, username, requestType, status, requestedAt }) => ({ id, username, requestType, status, requestedAt }));
  }, [filter]);

  function open(row: DataRequest, action: Action) {
    setPending({ row, action }); setReason(''); setConfirmation(''); setFeedback(null);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!pending || busy) return;
    const { row, action } = pending;
    if ((action === 'process' && confirmation !== 'ERASE') || (action === 'reject' && !reason.trim())) return;
    setBusy(true); setFeedback(null);
    const path = base + '/' + encodeURIComponent(row.id);
    try {
      if (action === 'process') {
        // Send the operator's typed confirmation, not a prefilled magic value.
        await request('POST', path + '/process', { body: { confirm: confirmation } });
        setFeedback({ ok: true, message: 'Account erasure processed.' });
      } else {
        await request('POST', path + '/review', { body: action === 'approve' ? { decision: 'APPROVE' }
          : { decision: 'REJECT', note: reason.trim() } });
        setFeedback({ ok: true, message: action === 'approve' ? 'Request approved for processing. No account data was erased.' : 'Request rejected.' });
      }
      setPending(null); list.retry();
    } catch (error) { setFeedback({ ok: false, message: readable(error) }); }
    finally { setBusy(false); }
  }

  return <Card title="Account erasure requests">
    <div className="tp-stack">
      <p className="tp-description">Review requests first. Approving a request does not erase the account; processing is a separate action.</p>
      <div className="tp-form-row">
        <label className="tp-field">Request status<select className="ui-input" aria-label="Request status" value={filter}
          onChange={event => setFilter(event.currentTarget.value)}>
          <option value="">All statuses</option>
          {Object.entries(statuses).map(([key, text]) => <option value={key} key={key}>{text}</option>)}
        </select></label>
        <Button tone="quiet" disabled={list.waiting} onClick={list.retry}>Refresh requests</Button>
      </div>
      {feedback && !pending ? <Notice tone={feedback.ok ? 'good' : 'bad'}>{feedback.message}</Notice> : null}
      <LoadState {...list} empty={list.data?.length === 0 ? 'No data requests match this view.' : undefined} />
      {list.data?.length ? <ul className="tp-result-list">
        {list.data.map(row => <li className="tp-result" key={row.id}><div className="tp-result-body">
          <strong>{row.username || 'Account request'}</strong>
          <p className="tp-meta">{statuses[row.status] || row.status}{row.requestType === 'GDPR' ? ' · GDPR' : ''}
            {row.requestedAt ? <> · <DateLabel value={row.requestedAt} /></> : null}</p>
        </div><div className="tp-actions">
          {row.status === 'DELETION_REQUESTED' ? <>
            <Button tone="quiet" onClick={() => open(row, 'approve')}>{labels.approve}</Button>
            <Button tone="quiet" onClick={() => open(row, 'reject')}>{labels.reject}</Button>
          </> : null}
          {row.status === 'UNDER_REVIEW' ? <Button tone="danger" onClick={() => open(row, 'process')}>{labels.process}</Button> : null}
        </div></li>)}
      </ul> : null}
    </div>
    {pending ? <Dialog open title={labels[pending.action] + ': ' + (pending.row.username || 'Account request')}
      onClose={() => { if (!busy) { setPending(null); setFeedback(null); } }}>
      <form className="tp-stack" onSubmit={event => void submit(event)}>
        <p>{pending.action === 'process' ? 'This erases or anonymises the account’s data on this instance. It cannot be undone.'
          : pending.action === 'approve' ? 'This approves the request for a separate processing step. It does not erase the account.'
          : 'This closes the request and records the reason for rejecting it.'}</p>
        {pending.action === 'reject' ? <label className="tp-field">Reason<textarea className="ui-input" value={reason}
          onChange={event => setReason(event.currentTarget.value)} maxLength={1000} required disabled={busy} /></label> : null}
        {pending.action === 'process' ? <label className="tp-field">Type ERASE to confirm<input className="ui-input" value={confirmation}
          autoComplete="off" spellCheck={false} onChange={event => setConfirmation(event.currentTarget.value)} required disabled={busy} /></label> : null}
        {feedback ? <Notice tone="bad">{feedback.message}</Notice> : null}
        <div className="tp-actions">
          <Button tone="quiet" disabled={busy} onClick={() => { setPending(null); setFeedback(null); }}>Cancel</Button>
          <Button tone={pending.action === 'process' ? 'danger' : 'primary'} type="submit"
            disabled={busy || (pending.action === 'reject' && !reason.trim()) || (pending.action === 'process' && confirmation !== 'ERASE')}>
            {busy ? 'Working…' : 'Confirm ' + labels[pending.action].toLowerCase()}
          </Button>
        </div>
      </form>
    </Dialog> : null}
  </Card>;
}
