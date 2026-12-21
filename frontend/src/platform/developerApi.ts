import { request } from './api';

const id = encodeURIComponent;
const v = '/api/v1';
const community = (server: string) => v + '/communities/' + id(server);
export type ScopeGroup = { name: string; scopes: { name: string; description: string }[] };
export type Key = { id: string; name: string; status: string; kind: string; scopes: string[]; expiresAt?: string; rateLimitPerMinute?: number };
export type Bot = { id: string; name: string; description?: string; status: string; ownerUserId?: string; installationId?: string | null; credential?: { scopes: string[] } };
export type Hook = { id: string; name: string; active: boolean };
export type Subscription = {id: string; webhookId: string; events: string[]};
export type Command = { id: string; name: string; description?: string };
export const DeveloperApi = {
  scopes: (signal: AbortSignal) => request<{groups: ScopeGroup[]}>('GET', v + '/scopes', {signal, auth: false}),
  instance: (signal: AbortSignal) => request<{name: string; apiVersion: string; eventVersion: number; features?: { botInstallLinks?: boolean; independentBotApplications?: boolean }}>('GET', v + '/instance', {signal, auth: false}),
  keys: (signal: AbortSignal) => request<{keys: Key[]}>('GET', v + '/keys', {signal}),
  createKey: (body: {name: string; scopes: string[]; expiresAt?: string}) => request<{key: Key; secret: string}>('POST', v + '/keys', {body}),
  rotateKey: (key: string) => request<{key: Key; secret: string}>('POST', v + '/keys/' + id(key) + '/rotate', {body: {overlapSeconds: 0}}),
  revokeKey: (key: string) => request('POST', v + '/keys/' + id(key) + '/revoke', {body: {}}),
  keyUsage: (key: string, signal: AbortSignal) => request<{windowMinutes: number; totals: Record<string, number>; byRoute: Array<{route: string; requests: number}>}>('GET', v + '/keys/' + id(key) + '/usage', {signal}),
  apps: (server: string, signal: AbortSignal) => request<{applications: Bot[]}>('GET', community(server) + '/applications', {signal}),
  createBot: (server: string, body: {name: string; description: string; scopes: string[]}) => request<{application: Bot; token: string}>('POST', community(server) + '/applications', {body}),
  rotateBot: (server: string, bot: string) => request<{token: string}>('POST', community(server) + '/applications/' + id(bot) + '/rotate-token'),
  renameBot: (server: string, bot: string, body: {name: string; description: string}) => request('PATCH', community(server) + '/applications/' + id(bot), {body}),
  revokeBot: (server: string, bot: string) => request('POST', community(server) + '/applications/' + id(bot) + '/revoke', {body: {}}),
  commands: (server: string, bot: string, signal: AbortSignal) => request<{commands: Command[]}>('GET', community(server) + '/applications/' + id(bot) + '/commands', {signal}),
  registerCommand: (server: string, bot: string, body: {name: string; description: string; response: string}) =>
    request('PUT', community(server) + '/applications/' + id(bot) + '/commands', {body}),
  removeCommand: (server: string, bot: string, command: string) =>
    request('DELETE', community(server) + '/applications/' + id(bot) + '/commands/' + id(command)),
  eventTypes: (signal: AbortSignal) => request<{types: string[]}>('GET', v + '/events', {signal}),
  createHook: (server: string, body: {name: string; url: string; events: string[]}) =>
    request<{webhook: Hook & {secret?: string}; secret?: string}>('POST', community(server) + '/webhooks', {body}),
  subscriptions: (server: string, signal: AbortSignal) => request<{subscriptions: Subscription[]}>('GET', community(server) + '/subscriptions', {signal}),
  subscribe: (server: string, webhookId: string, events: string[]) => request('POST', community(server) + '/subscriptions', {body: {webhookId, events}}),
  unsubscribe: (server: string, subscription: string) => request('DELETE', community(server) + '/subscriptions/' + id(subscription)),
  hooks: (server: string, signal: AbortSignal) => request<{webhooks: Hook[]}>('GET', community(server) + '/webhooks', {signal}),
  removeHook: (server: string, hook: string) => request('DELETE', community(server) + '/webhooks/' + id(hook)),
  rotateHook: (server: string, hook: string) => request<{secret: string}>('POST', community(server) + '/webhooks/' + id(hook) + '/rotate-secret'),
  deliveries: (server: string, hook: string, signal: AbortSignal) =>
    request<{deliveries: Delivery[]}>('GET', community(server) + '/webhooks/' + id(hook) + '/deliveries?limit=20', {signal}),
};

type Delivery = {id: string; status: string; statusCode?: number; eventType?: string; createdAt?: string};
export type FederatedPlace = {
  id: string; originInstanceId: string; originCommunityId: string; name: string; description?: string;
  originName?: string; originUrl?: string; relationship: string;
  channels?: {id: string; name: string; type: string; canPost?: boolean}[];
};
export type RelayedMessage = {
  id: string; author_username?: string; author_display_name?: string; content?: string; created_at?: string;
  origin_channel_id?: string; origin_message_id?: string; thread_root_id?: string; edited_at?: string; deleted?: boolean;
};
export type OutgoingRelay = {
  id: string; origin_channel_id: string; content?: string; created_at?: string; edited_at?: string;
  state: string; reason?: string; thread_root_id?: string; deleted?: boolean; published?: boolean;
  delivery_state?: 'sending' | 'retrying' | 'unconfirmed' | 'failed' | null;
};
const remote = (place: FederatedPlace) => '/api/continuum/communities/' + id(place.originInstanceId) + '/' + id(place.originCommunityId);
export const ContinuumApi = {
  communities: (signal: AbortSignal) => request<FederatedPlace[]>('GET', '/api/continuum/federated', {signal}),
  messages: (place: FederatedPlace, signal: AbortSignal, channel?: string) =>
    request<RelayedMessage[]>('GET', remote(place) + '/messages?' + new URLSearchParams({
      limit: '100', ...(channel ? {channel_id: channel} : {}),
    }).toString(), {signal}),
  outgoing: (place: FederatedPlace, signal: AbortSignal, channel?: string) =>
    request<OutgoingRelay[]>('GET', '/api/continuum/outgoing?' + new URLSearchParams({
      instance_id: place.originInstanceId, community_id: place.originCommunityId, ...(channel ? {channel_id: channel} : {}),
    }).toString(), {signal}),
  post: (place: FederatedPlace, channel: string, content: string, replyToId?: string) =>
    request<OutgoingRelay>('POST', remote(place) + '/channels/' + id(channel) + '/messages', {
      body: {content, ...(replyToId ? {replyToId} : {})},
    }),
  editOutgoing: (message: string, content: string) =>
    request<OutgoingRelay>('PATCH', '/api/continuum/outgoing/' + id(message), {body: {content}}),
  deleteOutgoing: (message: string) =>
    request<{ok: boolean}>('DELETE', '/api/continuum/outgoing/' + id(message)),
  membership: (place: FederatedPlace, join: boolean) => request('POST', remote(place) + (join ? '/join' : '/leave')),
};
