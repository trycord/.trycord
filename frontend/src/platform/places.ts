// The reader's communities, read once and shared.
//
// The rail, the community column and the home page all need the same list;
// reading it three times would be three chances to disagree. One store, one
// request in flight, and a failed read is kept as a failure rather than an
// empty answer.

import { Api, type ServerSummary } from './api';
import { createStore } from './store';

export interface PlacesState {
  status: 'idle' | 'loading' | 'ready' | 'failed';
  servers: ServerSummary[];
  error: string | null;
}

export const places = createStore<PlacesState>({
  status: 'idle', servers: [], error: null,
});

let inFlight: Promise<ServerSummary[]> | null = null;

export function loadPlaces(force = false): Promise<ServerSummary[]> {
  const current = places.get();
  if (!force && current.status === 'ready') return Promise.resolve(current.servers);
  if (inFlight) return inFlight;
  places.set({ ...current, status: 'loading' });
  inFlight = (async () => {
    try {
      const rows = await Api.servers();
      const servers = Array.isArray(rows) ? rows : [];
      places.set({ status: 'ready', servers, error: null });
      return servers;
    } catch (error) {
      places.set({
        status: 'failed',
        servers: [],
        error: error instanceof Error ? error.message : 'The communities could not be read.',
      });
      return [];
    } finally {
      inFlight = null;
    }
  })();
  return inFlight;
}

export function placeById(id: string): ServerSummary | null {
  return places.get().servers.find((server) => String(server.id) === String(id)) || null;
}
