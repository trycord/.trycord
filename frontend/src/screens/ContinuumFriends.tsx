import { useEffect, useState, type FormEvent } from 'react';
import { Api, ApiError, type ContinuumFriend, type ContinuumFriendSettings } from '../platform/api';
import { Dialog } from '../ui/overlays';
import { Button, Notice } from '../ui/primitives';

const message = (error: unknown) => error instanceof Error ? error.message : 'Try again in a moment.';
function parseAddress(raw: string) {
  const match = /^([a-zA-Z0-9][a-zA-Z0-9_.:-]{0,63})\s*\/\s*([a-zA-Z0-9][a-zA-Z0-9_.:-]{0,63})$/.exec(raw.trim());
  return match ? { instanceId: match[1]!, userId: match[2]! } : null;
}
const unavailable = (error: unknown) => error instanceof ApiError
  && (error.status === 404 || error.code === 'FEATURE_DISABLED' || error.code === 'PERMISSION_DENIED');

export function ContinuumFriends() {
  const [settings, setSettings] = useState<ContinuumFriendSettings | null>(null);
  const [rows, setRows] = useState<ContinuumFriend[]>([]);
  const [problem, setProblem] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [address, setAddress] = useState('');
  const [removing, setRemoving] = useState<ContinuumFriend | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    void Api.continuumFriendSettings(controller.signal).then(result => {
      if (controller.signal.aborted) return;
      if (typeof result?.enabled !== 'boolean') return;
      setSettings(result);
      if (result.enabled) return Api.continuumFriends(controller.signal).then(list => {
        if (!controller.signal.aborted) setRows(list);
      });
    }).catch(error => {
      if (!controller.signal.aborted && !unavailable(error)) setProblem(message(error));
    });
    return () => controller.abort();
  }, []);

  async function run(effect: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setProblem('');
    setNote('');
    try { await effect(); }
    catch (error) {
      if (error instanceof ApiError && error.code === 'FEATURE_DISABLED') setSettings(null);
      setProblem(message(error));
    } finally { setBusy(false); }
  }

  async function toggle(enabled: boolean) {
    await run(async () => {
      const current = await Api.setContinuumFriends(enabled);
      setSettings(current);
      setRows(current.enabled ? await Api.continuumFriends() : []);
    });
  }

  async function send(event: FormEvent) {
    event.preventDefault();
    const recipient = parseAddress(address);
    if (!recipient) { setProblem('Use the full address in the form instance ID / account ID.'); return; }
    await run(async () => {
      await Api.sendContinuumFriend(recipient);
      setAddress('');
      setNote('The other instance received your request.');
      setRows(await Api.continuumFriends());
    });
  }

  async function act(row: ContinuumFriend, action: 'accept' | 'remove') {
    await run(async () => {
      const updated = await Api.actContinuumFriend(row.id, action);
      setRemoving(null);
      setRows(previous => previous.map(current => current.id === updated.id ? updated : current));
    });
  }

  if (!settings) return null;
  const visible = rows.filter(row => row.state !== 'removed');
  const ownAddress = settings.address ? settings.address.instanceId + ' / ' + settings.address.userId : null;
  return <section className="ui-card tb-continuum-friends" aria-label="Cross-instance friends">
    <h2 className="ui-card-title">Cross-instance friends</h2>
    <div className="ui-card-body">
      <p className="tb-muted">Send requests to people on trusted Trycord instances. Both accounts have to opt in. Cross-instance messages aren’t available here.</p>
      <Button tone="quiet" disabled={busy} onClick={() => void toggle(!settings.enabled)}>
        {settings.enabled ? 'Turn off cross-instance friends' : 'Opt in to cross-instance friends'}
      </Button>
      {!!problem && <Notice tone="bad">{problem}</Notice>}
      {!!note && <Notice tone="good">{note}</Notice>}
      {settings.enabled && ownAddress ? <>
        <div className="tb-continuum-address">
          <label className="ui-field">
            <span className="ui-field-label">Your friend address (share privately)</span>
            <input className="ui-input" readOnly value={ownAddress} onFocus={event => event.currentTarget.select()} />
          </label>
          {navigator.clipboard ? <Button tone="quiet" onClick={() => void run(async () => {
            await navigator.clipboard.writeText(ownAddress);
            setNote('Friend address copied.');
          })} disabled={busy}>Copy address</Button> : null}
        </div>
        <form className="tb-continuum-address" onSubmit={event => void send(event)}>
          <label className="ui-field"><span className="ui-field-label">Their friend address</span>
            <input className="ui-input" value={address} onChange={event => setAddress(event.currentTarget.value)}
              placeholder="Instance ID / account ID" maxLength={131} required />
          </label>
          <Button type="submit" disabled={busy || !address.trim()}>Send cross-instance request</Button>
        </form>
        <Button tone="quiet" disabled={busy} onClick={() => void run(async () => setRows(await Api.continuumFriends()))}>
          Refresh cross-instance friends
        </Button>
        {visible.length ? <ul className="tb-list">
          {visible.map(row => <li key={row.id} className="tb-list-row">
            <span className="tb-list-main">
              <span className="tb-list-title">{row.peer.instanceId}</span>
              <span className="tb-list-sub">{row.peer.userId}</span>
              <span className="tb-list-sub">{row.state === 'accepted' ? 'Friend' : row.delivery === 'unconfirmed'
                ? 'Delivery not confirmed. You can resend this request.' : row.delivery === 'accepting'
                  ? 'Acceptance not confirmed. You can try again.' : row.direction === 'incoming'
                    ? 'Incoming request' : 'Waiting for an answer'}</span>
            </span>
            {row.state === 'pending' && row.direction === 'incoming'
              ? <Button disabled={busy} onClick={() => void act(row, 'accept')}>Accept</Button>
              : row.state === 'accepted'
                ? <Button tone="quiet" disabled={busy} onClick={() => setRemoving(row)}>Remove</Button>
                : null}
          </li>)}
        </ul> : <p className="tb-muted">No cross-instance friends or requests.</p>}
      </> : null}
    </div>
    {removing ? <Dialog open title="Remove cross-instance friend?"
      description="This removes the relationship on both instances."
      onClose={() => { if (!busy) setRemoving(null); }} actions={<>
        <Button tone="quiet" disabled={busy} onClick={() => setRemoving(null)}>Cancel</Button>
        <Button tone="danger" disabled={busy} onClick={() => void act(removing, 'remove')}>Remove friend</Button>
      </>}>{problem ? <Notice tone="bad">{problem}</Notice> : null}</Dialog> : null}
  </section>;
}
