import { useRef, useState, type FormEvent } from 'react';
import { ApiError, request } from '../platform/api';
import { Dialog } from '../ui/overlays';
import { Button, Notice, TextField } from '../ui/primitives';
import { DateLabel, LoadState, readable, useRead } from './PageDirectory';
import './admin-operations.css';
import './admin-federation.css';

type Inbound = { id: string; reason: string; contentType?: string; actionable?: boolean; status?: string; receivedAt?: string };
type RemoteMessage = { origin_instance_id: string; origin_message_id: string; origin_community_id: string; author_display_name?: string; author_username?: string; content?: string; deleted?: boolean; created_at?: string };
type RemoteMember = { origin_instance_id: string; origin_user_id: string; origin_community_id: string; display_name?: string; username?: string; state?: string; updated_at?: string };
type Decision = { kind: 'message'; row: RemoteMessage } | { kind: 'member'; row: RemoteMember; action: 'mute' | 'remove' | 'restore' };
const base = '/api/continuum/moderation';
const pair = (first: string, last: string) => '/' + encodeURIComponent(first) + '/' + encodeURIComponent(last);
const memberName = (row: RemoteMember) => row.display_name || row.username || 'Remote member';

export function AdminFederatedReports() {
  const inbound = useRead(signal => request<Inbound[]>('GET', '/api/federation-reports?limit=100', { signal }), []);
  const relay = useRead(async signal => {
    try {
      const [messages, members] = await Promise.all([
        request<RemoteMessage[]>('GET', base + '/messages', { signal }),
        request<RemoteMember[]>('GET', base + '/members', { signal }),
      ]);
      return { messages, members, disabled: false };
    } catch (error) {
      if (error instanceof ApiError && error.code === 'DISABLED') return { messages: [], members: [], disabled: true };
      throw error;
    }
  }, []);
  const names = useRead(signal => request<Array<{id:string; name:string}>>('GET', '/api/admin/servers?limit=100', { signal }), []);
  const [decision, setDecision] = useState<Decision | null>(null);
  const [why, setWhy] = useState('');
  const [notice, setNotice] = useState<{ text: string; relayed: boolean } | null>(null);
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const working = useRef(false);

  const community = (id: string) => names.data?.find(row => row.id === id)?.name || id;
  function open(next: Decision) { setDecision(next); setWhy(''); setProblem(''); }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!decision || working.current) return;
    working.current = true; setBusy(true); setProblem('');
    try {
      const { row } = decision;
      const reason = why.trim() || undefined;
      const result = decision.kind === 'message'
        ? await request<{ relayed?: boolean; reason?: string }>('DELETE', base + '/messages' + pair(row.origin_instance_id, decision.row.origin_message_id), { body: { reason } })
        : await request<{ relayed?: boolean; reason?: string }>('POST', base + '/members' + pair(row.origin_instance_id, decision.row.origin_user_id), { body: { community_id: row.origin_community_id, action: decision.action, reason } });
      setNotice({ text: result.relayed ? 'Applied here and the other instance was notified.'
        : 'Applied here. The other instance was not notified' + (result.reason ? ': ' + result.reason : '.'), relayed: !!result.relayed });
      setDecision(null); relay.retry();
    } catch (error) { setProblem(readable(error)); }
    finally { working.current = false; setBusy(false); }
  }
  const action = decision?.kind === 'message' ? 'Take back message' : decision ? decision.action.replace(/^./, c => c.toUpperCase()) + ' ' + memberName(decision.row) : '';
  return <div className="tp-stack">
    <header className="aow-toolbar"><div><p className="aow-kicker">Moderation / Continuum</p><h2>Federation reports</h2>
      <p className="tp-description">Review received references and moderate relay activity in communities on this instance.</p></div>
      <Button tone="quiet" onClick={() => { inbound.retry(); relay.retry(); names.retry(); }}>Refresh review</Button></header>
    {notice ? <Notice tone={notice.relayed ? 'good' : 'info'}>{notice.text}</Notice> : null}
    <section className="aow-sheet"><header className="aow-section"><h3>Reports received</h3></header><div className="aow-content">
      <p className="tp-description">A report includes a reference and reason, not the content or reporter’s identity.</p>
      <LoadState {...inbound} empty={inbound.data?.length === 0 ? 'No reports have arrived.' : undefined} />
      {inbound.data?.length ? <ul className="af-list">{inbound.data.map(row => <li className="af-row" key={row.id}>
        <div><strong>{row.reason}</strong><p className="tp-meta">{row.contentType || 'Message'}{row.receivedAt ? <> · <DateLabel value={row.receivedAt} /></> : null}</p></div>
        <div className="tp-actions"><span className="aow-tag">{row.actionable ? 'Actionable' : 'No content here'}</span><span className="aow-tag">{row.status || 'RECEIVED'}</span></div>
      </li>)}</ul> : null}
    </div></section>
    <LoadState {...relay} />
    {relay.data?.disabled ? <p className="aow-empty">Continuum is off. New relay moderation actions are unavailable.</p> : relay.data ? <div className="aow-sheet">
      <section><header className="aow-section"><h3>Relayed messages</h3></header><div className="aow-content">
        {relay.data.messages.length ? <ul className="af-list">{relay.data.messages.map(row => <li className="af-row" key={pair(row.origin_instance_id, row.origin_message_id)}>
          <div><strong>{row.content || '(A message that was taken back)'}</strong><p className="tp-meta">{row.author_display_name || row.author_username || 'Someone'} · {row.origin_instance_id} · {community(row.origin_community_id)}{row.created_at ? <> · <DateLabel value={row.created_at} /></> : null}</p></div>
          {row.deleted ? <span className="aow-tag">Taken back</span> : <Button tone="quiet" onClick={() => open({ kind: 'message', row })}>Take back</Button>}
        </li>)}</ul> : <p>No relayed messages.</p>}
      </div></section>
      <section><header className="aow-section"><h3>Remote community members</h3></header><div className="aow-content">
        {relay.data.members.length ? <ul className="af-list">{relay.data.members.map(row => <li className="af-row" key={pair(row.origin_instance_id, row.origin_user_id) + '/' + row.origin_community_id}>
          <div><strong>{memberName(row)}</strong><p className="tp-meta">{row.origin_instance_id} · {community(row.origin_community_id)}{row.updated_at ? <> · <DateLabel value={row.updated_at} /></> : null}</p></div>
          <div className="tp-actions"><span className="aow-tag">{row.state || 'joined'}</span>
          <details className="aow-disclosure"><summary aria-label={'Moderate ' + memberName(row)}>Moderate</summary>
            {(['mute', 'remove', 'restore'] as const).map(action => <Button key={action} tone={action === 'remove' ? 'danger' : 'quiet'} onClick={() => open({ kind: 'member', row, action })}>{action.replace(/^./, c => c.toUpperCase())}</Button>)}
          </details></div>
        </li>)}</ul> : <p>No remote members in the relay.</p>}
      </div></section>
    </div> : null}
    {decision ? <Dialog open title={action + '?'} onClose={() => { if (!working.current) setDecision(null); }}
      description={decision.kind === 'message' ? 'This removes the local copy. Trycord will attempt to notify the other instance to remove its copy.'
        : decision.action === 'restore' ? 'This allows the member to participate again. Trycord will attempt to notify their instance.'
          : 'This restricts the member in this community. Trycord will attempt to notify their instance.'}>
      <form className="tp-stack" onSubmit={submit}>
        <TextField label="Reason for the audit trail" value={why} onChange={event => setWhy(event.currentTarget.value)} disabled={busy}/>
        {problem ? <Notice tone="bad">{problem}</Notice> : null}
        <div className="tp-actions"><Button type="button" tone="quiet" disabled={busy} onClick={() => setDecision(null)}>Cancel</Button>
          <Button type="submit" tone={decision.kind === 'message' || decision.action === 'remove' ? 'danger' : 'primary'} disabled={busy}>{busy ? 'Applying…' : action}</Button></div>
      </form>
    </Dialog> : null}
  </div>;
}
