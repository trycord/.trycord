import { backendUrl } from './config';
import { ContinuumApi, type FederatedPlace } from './developerApi';
import { matchRoute } from './router';
import { session } from './session';
import { createStore } from './store';
import { useStore } from './useStore';

type Directory = { scope: string; status: 'idle' | 'loading' | 'ready' | 'failed'; rows: FederatedPlace[]; error: string | null };
const directory = createStore<Directory>({ scope: '', status: 'idle', rows: [], error: null });
let request: AbortController | null = null;
const scopeFor = (id?: string) => id ? JSON.stringify([backendUrl(), id]) : '';
session.subscribe(() => {
  const state = session.get();
  const scope = scopeFor(state.status === 'signed-in' ? state.user?.id : undefined);
  if (directory.get().scope !== scope) {
    request?.abort();
    request = null;
    directory.set({ scope, status: 'idle', rows: [], error: null });
  }
});

export function useFederatedPlaces(): Directory {
  const state = useStore(session);
  const scope = scopeFor(state.status === 'signed-in' ? state.user?.id : undefined);
  const value = useStore(directory);
  return value.scope === scope && !!scope ? value : { scope, status: 'idle', rows: [], error: null };
}

export async function refreshFederatedPlaces(force = false) {
  const state = session.get();
  const scope = scopeFor(state.status === 'signed-in' ? state.user?.id : undefined);
  const current = directory.get();
  if (!scope || (!force && current.scope === scope && current.status !== 'idle')) return;
  request?.abort();
  const controller = new AbortController();
  request = controller;
  directory.set({ scope, status: 'loading', rows: current.scope === scope ? current.rows : [], error: null });
  try {
    const rows = await ContinuumApi.communities(controller.signal);
    if (!controller.signal.aborted) directory.set({ scope, status: 'ready', rows: Array.isArray(rows) ? rows : [], error: null });
  } catch (error) {
    if (!controller.signal.aborted) directory.set({ scope, status: 'failed', rows: [], error: error instanceof Error ? error.message : 'Federated communities could not be read.' });
  } finally { if (request === controller) request = null; }
}

export function forgetFederatedMembership(place: FederatedPlace) {
  directory.update(value => ({ ...value, rows: value.rows.map(row => sameFederatedPlace(row, place.originInstanceId, place.originCommunityId)
    ? { ...row, relationship: 'left' } : row) }));
}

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
