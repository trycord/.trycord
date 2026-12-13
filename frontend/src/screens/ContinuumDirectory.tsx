import { useEffect, useState } from 'react';
import { ContinuumApi as Continuum, type FederatedPlace } from '../platform/developerApi';
import { Button, Card, Notice, TextField } from '../ui/primitives';
import { Dialog } from '../ui/overlays';
import { forgetFederatedMembership, refreshFederatedPlaces, useFederatedPlaces } from '../platform/federatedPlaces';
import { federatedRoute } from '../platform/federatedRoutes';
import { navigate } from '../platform/router';
import { LoadState, Page, PageLink, readable } from './PageDirectory';
import './developer-console.css';

export function ContinuumDirectory() {
  const result = useFederatedPlaces();
  useEffect(() => { void refreshFederatedPlaces(); }, [result.scope]);
  const [query, setQuery] = useState('');
  const [confirm, setConfirm] = useState<FederatedPlace | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const places = result.rows;
  const visible = places.filter(place => [place.name, place.originName, place.description].some(value =>
    value?.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())));

  async function changeMembership() {
    if (!confirm || busy) return;
    const target = confirm;
    const join = target.relationship !== 'joined';
    setConfirm(null); setBusy(true); setError(null);
    try {
      await Continuum.membership(target, join);
      if (!join) forgetFederatedMembership(target);
      await refreshFederatedPlaces(true);
      if (join) navigate(federatedRoute(target));
    } catch (failure) {setError(readable(failure));}
    finally {setBusy(false);}
  }
  return <Page group="Continuum" title="Federated communities" summary="Explore communities relayed to this Trycord instance. Remote communities keep their own rules and data."
    actions={<Button tone="quiet" onClick={() => void refreshFederatedPlaces(true)} disabled={busy}>Refresh directory</Button>}>
    <TextField type="search" label="Filter federated communities" value={query} onChange={event => setQuery(event.target.value)} />
    {error ? <Notice tone="bad">{error}</Notice> : null}
    <LoadState waiting={result.status === 'loading' || result.status === 'idle'} error={result.error} retry={() => void refreshFederatedPlaces(true)} empty={result.status === 'ready' && !visible.length ? (query.trim() ? 'No relayed communities match this filter.' : 'No relayed communities are available. Continuum may be disabled or this instance may have no peers.') : undefined} />
    {visible.map(place => <Card title={place.name} key={place.id} footer={<div className="tp-actions">
      {place.relationship === 'joined' ? <PageLink to={federatedRoute(place)}>Open community</PageLink> : null}
      {(place.relationship === 'joined' || place.relationship === 'discovered' || place.relationship === 'left') ? <Button tone="quiet" disabled={busy} onClick={() => setConfirm(place)}>{place.relationship === 'joined' ? 'Leave community' : 'Join community'}</Button> : null}
    </div>}>
      <p className="tp-description">{place.originName || 'Remote instance'} · {place.relationship === 'joined' ? 'Joined' : place.relationship}</p>
      {place.description ? <p>{place.description}</p> : null}
      {!!place.channels?.length ? <ul className="tp-description">{place.channels.map(channel => <li key={channel.id}>{channel.name} · {channel.type}</li>)}</ul> : null}
    </Card>)}
    <Dialog open={!!confirm} onClose={() => setConfirm(null)}
      title={confirm?.relationship === 'joined' ? 'Leave federated community?' : 'Join federated community?'}
      description={confirm?.relationship === 'joined' ? 'This stops your account following this community. The origin receives a membership event.' : 'Your instance sends a membership event to the origin. The remote instance decides what you can do.'}
      actions={<><Button tone="quiet" onClick={() => setConfirm(null)}>Cancel</Button><Button disabled={busy} onClick={() => void changeMembership()}>{confirm?.relationship === 'joined' ? 'Leave' : 'Join'}</Button></>} />
  </Page>;
}
