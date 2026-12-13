import { useState } from 'react';
import { ContinuumApi as Continuum, type FederatedPlace } from '../platform/developerApi';
import { Button, Card, Notice, TextField } from '../ui/primitives';
import { Dialog } from '../ui/overlays';
import { DateLabel, LoadState, Page, readable, useRead } from './PageDirectory';
import './developer-console.css';

function RelayedHistory({place}: {place: FederatedPlace}) {
  const history = useRead(signal => Continuum.messages(place, signal), [place.originInstanceId, place.originCommunityId]);
  return <Card title={'Relayed history · ' + place.name} footer={<Button tone="quiet" onClick={history.retry}>Refresh history</Button>}>
    <p className="tp-description">This is a local copy. The origin instance controls membership and permissions.</p>
    <LoadState {...history} empty={history.data?.length === 0 ? 'No relayed messages are available.' : undefined} />
    {history.data?.map(row => <article key={row.id} className="td-row">
      <div>
        <strong>{row.author_display_name || row.author_username || 'Remote member'}</strong>
        <span className="tp-description"> · {place.channels?.find(channel => channel.id === row.origin_channel_id)?.name || 'Remote channel'}</span>
        <p className="td-relay-text">{row.deleted ? 'Message removed by its origin.' : row.content || 'No text content.'}</p>
      </div>
      <DateLabel value={row.created_at} />
    </article>)}
  </Card>;
}

export function ContinuumDirectory() {
  const result = useRead(Continuum.communities, []);
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState('');
  const [confirm, setConfirm] = useState<FederatedPlace | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const places = result.data || [];
  const visible = places.filter(place => [place.name, place.originName, place.description].some(value =>
    value?.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())));
  const active = places.find(place => place.id === selected && place.relationship === 'joined');

  async function changeMembership() {
    if (!confirm || busy) return;
    const target = confirm;
    const join = target.relationship !== 'joined';
    setConfirm(null); setBusy(true); setError(null);
    try {
      await Continuum.membership(target, join);
      setSelected(join ? target.id : '');
      result.retry();
    } catch (failure) {setError(readable(failure));}
    finally {setBusy(false);}
  }
  return <Page group="Continuum" title="Federated communities" summary="Explore communities relayed to this Trycord instance. Remote communities keep their own rules and data."
    actions={<Button tone="quiet" onClick={result.retry} disabled={busy}>Refresh directory</Button>}>
    <TextField type="search" label="Filter federated communities" value={query} onChange={event => setQuery(event.target.value)} />
    {error ? <Notice tone="bad">{error}</Notice> : null}
    <LoadState {...result} empty={result.data && !visible.length ? (query.trim() ? 'No relayed communities match this filter.' : 'No relayed communities are available. Continuum may be disabled or this instance may have no peers.') : undefined} />
    {visible.map(place => <Card title={place.name} key={place.id} footer={<div className="tp-actions">
      {place.relationship === 'joined' ? <Button tone="quiet" onClick={() => setSelected(selected === place.id ? '' : place.id)}>{selected === place.id ? 'Hide relayed history' : 'Read relayed history'}</Button> : null}
      {(place.relationship === 'joined' || place.relationship === 'discovered' || place.relationship === 'left') ? <Button tone="quiet" disabled={busy} onClick={() => setConfirm(place)}>{place.relationship === 'joined' ? 'Leave community' : 'Join community'}</Button> : null}
    </div>}>
      <p className="tp-description">{place.originName || 'Remote instance'} · {place.relationship === 'joined' ? 'Joined' : place.relationship}</p>
      {place.description ? <p>{place.description}</p> : null}
      {!!place.channels?.length ? <ul className="tp-description">{place.channels.map(channel => <li key={channel.id}>{channel.name} · {channel.type}</li>)}</ul> : null}
    </Card>)}
    {active ? <RelayedHistory key={active.id} place={active} /> : null}
    <Dialog open={!!confirm} onClose={() => setConfirm(null)}
      title={confirm?.relationship === 'joined' ? 'Leave federated community?' : 'Join federated community?'}
      description={confirm?.relationship === 'joined' ? 'This stops your account following this community. The origin receives a membership event.' : 'Your instance sends a membership event to the origin. The remote instance decides what you can do.'}
      actions={<><Button tone="quiet" onClick={() => setConfirm(null)}>Cancel</Button><Button disabled={busy} onClick={() => void changeMembership()}>{confirm?.relationship === 'joined' ? 'Leave' : 'Join'}</Button></>} />
  </Page>;
}
