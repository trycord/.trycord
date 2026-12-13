import type { FederatedPlace } from './developerApi';
import { matchRoute } from './router';

export const FEDERATED_ROUTES = ['/federation/community/:instance/:community', '/federation/community/:instance/:community/channel/:channel'] as const;

export function federatedRoute(place: FederatedPlace, channel?: string) {
  return '/federation/community/' + encodeURIComponent(place.originInstanceId) + '/' + encodeURIComponent(place.originCommunityId)
    + (channel ? '/channel/' + encodeURIComponent(channel) : '');
}

export function federatedLocation(path: string) {
  const hit = matchRoute(FEDERATED_ROUTES, path);
  return hit?.rest.length === 0 ? hit.params : null;
}

export function sameFederatedPlace(place: FederatedPlace, instance?: string, community?: string) {
  return place.originInstanceId === instance && place.originCommunityId === community;
}

export function federatedChannel(place: FederatedPlace, channelId?: string) {
  const channels = place.channels || [];
  return channelId ? channels.find(channel => channel.id === channelId) :
    channels.find(channel => channel.type === 'text' && channel.canPost) || channels.find(channel => channel.type === 'text') || channels[0];
}
