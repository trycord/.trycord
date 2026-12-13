import { useState } from 'react';
import { FederatedConversation } from '../features/federation/FederatedConversation';
import { refreshFederatedPlaces, useFederatedPlaces } from '../platform/federatedPlaces';
import { federatedChannel, federatedRoute, sameFederatedPlace } from '../platform/federatedRoutes';
import { LoadState, Page, PageLink } from './PageDirectory';

export function FederatedWorkspace({ instance, community, channel }: { instance: string; community: string; channel?: string }) {
  const { rows, status, error, scope } = useFederatedPlaces();
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const place = rows.find(row => row.relationship === 'joined' && sameFederatedPlace(row, instance, community));
  const shown = place && federatedChannel(place, channel);
  if (place && shown) {
    const key = scope + ':' + federatedRoute(place, shown.id);
    return <FederatedConversation key={key} place={place} channel={shown} draftValue={drafts[key] || ''}
      onDraft={value => setDrafts(current => ({ ...current, [key]: value }))} />;
  }
  return <Page group="Continuum" title={place?.name || 'Federated community'}
    summary={place ? (channel ? 'This channel is no longer shared with this instance.' : 'The origin has not shared any channels with this instance.')
      : status === 'ready' ? 'This community is unavailable or you have not joined it.' : 'Checking your membership on this instance.'}
    actions={<>{place && channel ? <PageLink to={federatedRoute(place)}>Open community</PageLink> : null}
      <PageLink to="/federation">Federation directory</PageLink></>}>
    <LoadState waiting={status === 'idle' || status === 'loading'} error={error} retry={() => void refreshFederatedPlaces(true)} />
  </Page>;
}
