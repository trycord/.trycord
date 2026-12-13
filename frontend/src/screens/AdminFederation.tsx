import { useRef, useState, type FormEvent } from 'react';
import { ApiError, request } from '../platform/api';
import { Button, Notice, TextField } from '../ui/primitives';
import { Dialog } from '../ui/overlays';
import { DateLabel, LoadState, PageLink, readable, useRead } from './PageDirectory';
import { AdminContinuumTools } from './AdminCompatibility';
import './admin-operations.css';
import './admin-federation.css';

const root = '/api/continuum';
type Trust = 'pending' | 'trusted' | 'blocked';
type Peer = { id: string; name: string; origin: string; trust_status: Trust; public_key?: string };
type Identity = { instance_id: string; protocol: string; protocol_version: string; enabled: boolean; public_key: string };
type Candidate = { origin: string; discovery: Identity };
type EventLog = { id?: string; event_id?: string; kind?: string; status?: string; instance_id?: string; received_at?: string; attempted_at?: string; created_at?: string; processed?: boolean | number; attempts?: number; max_attempts?: number; error?: string | null };
type Activity = 'events' | 'deliveries' | 'inbox';
type Pending = { peer: Peer; change: Trust | 'remove' };
const options: Record<Activity, string> = { events: 'Outbox', deliveries: 'Delivery attempts', inbox: 'Inbox' };
async function peersApi(signal?: AbortSignal): Promise<{ enabled: boolean; rows: Peer[] }> {
  try { return { enabled: true, rows: await request<Peer[]>('GET', root + '/instances', { signal }) }; }
  catch (error) {
    if (error instanceof ApiError && error.code === 'DISABLED') return { enabled: false, rows: [] };
    throw error;
  }
}
const peerPath = (id: string) => root + '/instances/' + encodeURIComponent(id);

function FederationIdentity() {
  const viewKey = useRef<HTMLTextAreaElement>(null);
  const [copyStatus, setCopyStatus] = useState('');
  async function copy(value: string) {
    try { await navigator.clipboard.writeText(value); setCopyStatus('Public signing key copied.'); }
    catch { viewKey.current?.focus(); viewKey.current?.select(); setCopyStatus('Public key selected. Copy it using your device controls.'); }
  }
  const local = useRead(signal => request<Identity>('GET', '/.well-known/trycord', { signal, auth: false }), []);
  const publicKey = local.data?.public_key;
  const validKey = typeof publicKey === 'string' && publicKey.includes('BEGIN PUBLIC KEY') && !publicKey.includes('PRIVATE KEY');
  return <details className="aow-sheet aow-fold"><summary>This instance’s public identity</summary><div className="aow-content">
    <LoadState {...local} />
    {local.data ? <>
      <p className="tp-description">Give another operator your instance origin and this public identity. Never share a private key.</p>
      <dl className="af-details">
        <div><dt>Instance ID</dt><dd>{local.data.instance_id}</dd></div>
        <div><dt>Protocol version</dt><dd>{local.data.protocol_version}</dd></div>
      </dl>
      {validKey && publicKey ? <>
        <label className="tp-field">Public signing key<textarea ref={viewKey} readOnly rows={3} className="ui-input af-key" value={publicKey} /></label>
        <div><Button tone="quiet" onClick={() => void copy(publicKey)}>Copy public key</Button></div>
        {copyStatus ? <p role="status">{copyStatus}</p> : null}
      </> : <p className="tp-description">The server did not advertise a valid public signing key.</p>}
    </> : null}
  </div></details>;
}

function FederationActivity({ tab }: { tab: Activity }) {
  const read = useRead(signal => request<EventLog[]>('GET', root + '/' + tab + '?limit=25', { signal }), [tab]);
  return <div className="tb-stack">
    <div className="tp-actions"><Button tone="quiet" onClick={read.retry}>Refresh {options[tab].toLowerCase()}</Button></div>
    <LoadState {...read} empty={read.data?.length === 0 ? 'No entries yet.' : undefined} />
    {read.data?.length ? <ul className="af-list">
      {read.data.map((record, index) => <li className="af-row" key={record.id || (record.event_id || '') + '/' + index}>
        <div><strong>{record.kind?.replaceAll('.', ' ') || record.event_id || 'Delivery attempt'}</strong>
          {record.instance_id ? <p className="tp-meta">{record.instance_id}</p> : null}
          {record.error ? <p className="tp-description">{record.error}</p> : null}</div>
        <span className="tp-meta">{tab === 'inbox' ? record.processed ? 'Processed' : 'Held' : record.status || ''}
          {typeof record.attempts === 'number' ? ' · ' + record.attempts + (typeof record.max_attempts === 'number' ? ' / ' + record.max_attempts : '') + ' attempts' : ''}
          {record.received_at || record.attempted_at || record.created_at ? <> · <DateLabel value={record.received_at || record.attempted_at || record.created_at} /></> : null}</span>
      </li>)}
    </ul> : null}
  </div>;
}

export function AdminFederation() {
  const peers = useRead(peersApi, []);
  const [origin, setOrigin] = useState('');
  const [label, setLabel] = useState('');
  const [candidate, setCandidate] = useState<Candidate | null>(null);
  const [problem, setProblem] = useState('');
  const [problemArea, setProblemArea] = useState<'form' | 'list' | 'dialog'>('list');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState('');
  const [pending, setPending] = useState<Pending | null>(null);
  const [activity, setActivity] = useState<Activity>('events');
  const disabled = peers.data?.enabled === false;
  const rows = peers.data?.rows;
  async function run(key: string, operation: () => Promise<void>, area: typeof problemArea = 'list') {
    if (busy) return;
    setBusy(key); setProblemArea(area); setProblem(''); setNotice('');
    try { await operation(); } catch (error) { setProblem(readable(error)); }
    finally { setBusy(''); }
  }
  function probe(event: FormEvent) {
    event.preventDefault();
    setCandidate(null);
    void run('probe', async () => {
      const result = await request<Candidate>('GET', root + '/probe?origin=' + encodeURIComponent(origin.trim()));
      const doc = result.discovery;
      if (doc?.protocol !== 'trycord-continuum' || !doc.instance_id?.trim() || !doc.public_key?.includes('BEGIN PUBLIC KEY') || doc.public_key.includes('PRIVATE KEY')) {
        throw new Error('That address did not return a valid Trycord Continuum identity.');
      }
      if (!doc.enabled) throw new Error('The other instance has Continuum turned off.');
      if (rows?.some(item => item.id === doc.instance_id || item.origin === result.origin)) {
        throw new Error('This instance is already on your connected instances list.');
      }
      setCandidate(result);
      setLabel(doc.instance_id);
    }, 'form');
  }
  function add(event: FormEvent) {
    event.preventDefault();
    if (!candidate) return;
    void run('add', async () => {
      await request('POST', root + '/instances', { body: {
        id: candidate.discovery.instance_id, name: label.trim() || candidate.discovery.instance_id,
        origin: candidate.origin, public_key: candidate.discovery.public_key,
      } });
      setOrigin(''); setLabel(''); setCandidate(null);
      setNotice('Instance added as pending. Nothing is exchanged until you trust it.');
      peers.retry();
    }, 'form');
  }
  const actionText = pending?.change === 'remove' ? 'Remove instance' : pending?.change === 'trusted' ? 'Trust instance'
    : pending?.change === 'blocked' ? 'Block instance' : 'Set to pending';
  function confirm() {
    if (!pending) return;
    const { peer, change } = pending;
    void run(peer.id, async () => {
      if (change === 'remove') await request('DELETE', peerPath(peer.id));
      else await request('PATCH', peerPath(peer.id) + '/trust', { body: { trust_status: change } });
      setNotice(change === 'remove' ? peer.name + ' was removed.' : peer.name + ' is now ' + change + '.');
      setPending(null); peers.retry();
    }, 'dialog');
  }
  function sync(peer: Peer) {
    void run(peer.id, async () => {
      const response = await request<{ imported: unknown[] }>('POST', peerPath(peer.id) + '/sync');
      const count = response.imported.length;
      setNotice(peer.name + ': ' + (count === 0 ? 'no communities advertised.' :
        count + (count === 1 ? ' community synced.' : ' communities synced.')));
    });
  }
  return <div className="tp-stack">
    <header className="aow-toolbar">
      <div><p className="aow-kicker">Instance / Network</p><h2>Continuum federation</h2>
        <p className="tp-description">Review instance identities and choose which peers can exchange signed events.</p></div>
      <div className="tp-actions">
        {peers.data?.enabled ? <><Button tone="quiet" onClick={peers.retry}>Refresh instances</Button><PageLink to="/admin/settings">Configuration Centre</PageLink></> : null}
      </div>
    </header>
    <AdminContinuumTools onChanged={peers.retry} />
    {disabled ? <section className="aow-sheet aow-content"><h3>Continuum is off</h3><p className="tp-description">This instance is not exchanging events with other instances. To enable it, open Federation in the Configuration Centre.</p>
      <PageLink to="/admin/settings">Open Configuration Centre</PageLink></section>
      : <section className="aow-sheet"><header className="aow-section"><h3>Connected instances</h3><span>{rows ? rows.length + ' linked · ' + rows.filter(peer => peer.trust_status === 'trusted').length + ' trusted' : ''}</span></header>
        <div className="aow-content">
        <LoadState {...peers} empty={rows?.length === 0 ? 'No peer instances linked.' : undefined} />
        {notice ? <p role="status">{notice}</p> : null}
        {problem && problemArea === 'list' ? <Notice tone="bad">{problem}</Notice> : null}
        {rows?.length ? <ul className="af-list">{rows.map(peer => <li className="af-row" key={peer.id}>
          <div><strong>{peer.name}</strong><p className="tp-meta">{peer.id} · {peer.origin}</p></div>
          <div className="tp-actions" aria-label={'Actions for ' + peer.name}>
            <span className="aow-tag" data-state={peer.trust_status === 'trusted' ? 'ready' : 'attention'}>{peer.trust_status === 'trusted' ? 'Trusted' : peer.trust_status === 'blocked' ? 'Blocked' : 'Pending'}</span>
            {peer.trust_status !== 'trusted' ? <Button tone="quiet" disabled={!!busy} onClick={() => setPending({ peer, change: 'trusted' })}>Trust</Button> : <Button tone="quiet" disabled={!!busy} onClick={() => sync(peer)}>Sync communities</Button>}
            <details className="aow-disclosure"><summary aria-label={'Manage trust for ' + peer.name}>Manage</summary>
            {peer.trust_status !== 'blocked' ? <Button tone="quiet" disabled={!!busy} onClick={() => setPending({ peer, change: 'blocked' })}>Block</Button> : null}
            {peer.trust_status !== 'pending' ? <Button tone="quiet" disabled={!!busy} onClick={() => setPending({ peer, change: 'pending' })}>Set to pending</Button> : null}
            {peer.trust_status !== 'trusted' ? <Button tone="danger" disabled={!!busy} onClick={() => setPending({ peer, change: 'remove' })}>Remove</Button> : null}
            </details>
          </div>
        </li>)}</ul> : null}
      </div></section>}
    {peers.data?.enabled ? <>
      <section className="aow-sheet"><header className="aow-section"><h3>Link another instance</h3></header><div className="aow-content">
        {problem && problemArea === 'form' ? <Notice tone="bad">{problem}</Notice> : null}
        <form className="tp-stack" onSubmit={probe}>
          <TextField label="Remote instance origin" type="url" required maxLength={300} value={origin}
            onChange={event => { setOrigin(event.currentTarget.value); setCandidate(null); setProblem(''); }} disabled={!!busy} />
          <p className="tp-description">Enter the origin of the remote Trycord server. Checking its advertised identity does not link it.</p>
          <div className="tp-actions"><Button type="submit" disabled={!!busy || !origin.trim()}>{busy === 'probe' ? 'Checking…' : 'Check instance'}</Button></div>
        </form>
        {candidate ? <form className="tp-stack af-review" onSubmit={add}>
          <h3>Review instance identity</h3>
          <dl className="af-details"><div><dt>Origin</dt><dd>{candidate.origin}</dd></div><div><dt>Instance ID</dt><dd>{candidate.discovery.instance_id}</dd></div><div><dt>Protocol version</dt><dd>{candidate.discovery.protocol_version || 'Not reported'}</dd></div></dl>
          <label className="tp-field">Advertised public key<textarea readOnly rows={3} className="ui-input af-key" value={candidate.discovery.public_key} /></label>
          <TextField label="Local display name" value={label} maxLength={100} onChange={event => setLabel(event.currentTarget.value)} />
          <div className="tp-actions"><Button type="submit" disabled={!!busy}>Add as pending</Button></div>
        </form> : null}
      </div></section>
      <FederationIdentity />
      <details className="aow-sheet aow-fold"><summary>Federation activity</summary><div className="aow-content">
        <label className="tp-field">View activity<select className="ui-input" value={activity} onChange={event => setActivity(event.currentTarget.value as Activity)}>
          {(Object.keys(options) as Activity[]).map(tab => <option key={tab} value={tab}>{options[tab]}</option>)}
        </select></label>
        <FederationActivity key={activity} tab={activity} />
      </div></details>
    </> : null}
    <Dialog open={!!pending} title={actionText + '?'} onClose={() => { if (!busy) { setPending(null); setProblem(''); } }}>
      {pending ? <div className="tp-stack"><p><strong>{pending.peer.name}</strong> · {pending.peer.origin}</p>
        <p>{pending.change === 'trusted' ? 'This allows signed Continuum events to be exchanged with the peer.'
          : pending.change === 'remove' ? 'New events from this peer will not be accepted, and its remote communities will be revoked here.'
          : 'Signed events will not be exchanged while this peer is not trusted.'}</p>
        {problem && problemArea === 'dialog' ? <Notice tone="bad">{problem}</Notice> : null}
        <div className="tp-actions"><Button tone="quiet" disabled={!!busy} onClick={() => { setPending(null); setProblem(''); }}>Cancel</Button>
          <Button tone={pending.change === 'remove' || pending.change === 'blocked' ? 'danger' : 'primary'} disabled={!!busy} onClick={confirm}>{actionText}</Button></div>
      </div> : null}
    </Dialog>
  </div>;
}

export { AdminFederatedReports } from './AdminFederatedReports';
