// The migration bridge to the established platform modules.
//
// The rebuild replaces the interface, not the protocols. E2EE, and the store
// the E2EE surface reads its account from, are the existing client's modules,
// imported unchanged: reimplementing the encryption glue in a rebuild would
// be exactly the kind of E2EE change the project forbids, and a subtle mistake
// there is the worst bug this product could ship.
//
// Both clients keep the same browser state under the same keys
// (`trycord.token.<origin>`, `trycord.backendUrl`), so the bridged modules
// read the session the rebuild signed in. The bridge is removed when the
// interface no longer needs the old store - not before.
//
// This module is intentionally the only place that reaches into the old tree.

// @ts-ignore -- the established modules are plain JavaScript without declarations.
import { State as legacyState } from '../../packages/store.js';
// @ts-ignore -- the established modules are plain JavaScript without declarations.
import * as encryptedModule from '../../js/ui/encrypted.js';

// @ts-ignore -- the legacy nav helper is a JavaScript module.
import { setBase as legacySetBase } from '../../packages/nav.js';
import { clientMount } from './router';

legacySetBase(clientMount());

export interface LegacyAccount {
  id: string;
  username: string;
  displayName: string;
}

// The surface of the E2EE adapter the rebuild uses. It is declared here so the
// React code is typed even though the module it comes from is JavaScript.
// The authenticated media address, from the established media module: a
// picture is fetched with the session and handed back as an object URL.
// @ts-ignore -- the established modules are plain JavaScript without declarations.
import { clearMediaCache, mediaUrl as legacyMediaUrl } from '../../packages/media.js';
// The established icon set: one catalogue, one stroke, one fallback.
// @ts-ignore -- the established modules are plain JavaScript without declarations.
import { icon as legacyIcon } from '../../packages/icons.js';
// The established voice session: one seat, the mesh, the server's roster.
// @ts-ignore -- established modules are plain JavaScript without declarations.
import * as voiceModule from '../../packages/voiceSession.js';
// The realtime gateway, from the established module: the same socket and the
// same event names the current client uses.
// @ts-ignore -- the established modules are plain JavaScript without declarations.
import * as realtimeModule from '../../packages/realtime.js';

export interface RealtimeSurface {
  connect(): void;
  disconnect(): void;
  on(type: string, handler: (event: unknown) => void): () => void;
  joinDm(conversationId: string): void;
  leaveDm(): void;
  joinChannel(channelId: string): void;
  leaveChannel(): void;
  typing(conversationId: string): void;
  channelTyping(channelId: string): void;
}

export const realtime = realtimeModule as unknown as RealtimeSurface;

// The DM event names the gateway sends, read from the established catalogue.
// The cast is the bridge boundary: the module is JavaScript, and these five
// names are the ones its DM frames use.
const events = (realtimeModule as unknown as { EVENTS: Record<string, string> }).EVENTS;
export const dmEvents = {
  message: events.DM_MESSAGE,
  updated: events.DM_MESSAGE_UPDATED,
  deleted: events.DM_MESSAGE_DELETED,
  reaction: events.DM_MESSAGE_REACTION,
  embeds: events.DM_MESSAGE_EMBEDS,
  typing: events.DM_TYPING,
  invite: events.DM_INVITE,
  read: events.DM_READ,
  conversation: events.DM_CONVERSATION_UPDATED,
  pinned: events.DM_PINNED,
  unpinned: events.DM_UNPINNED,
} as Record<'message' | 'updated' | 'deleted' | 'reaction' | 'embeds' | 'typing' | 'invite' | 'read' | 'conversation' | 'pinned' | 'unpinned', string>;

// The channel frames use their own names, including the typing signal the
// gateway relays to the channel room and never stores.
export const channelEvents = {
  message: events.MESSAGE,
  updated: events.MESSAGE_UPDATED,
  deleted: events.MESSAGE_DELETED,
  reaction: events.MESSAGE_REACTION,
  embeds: events.MESSAGE_EMBEDS,
  typing: events.TYPING,
  pinned: events.MESSAGE_PINNED,
  unpinned: events.MESSAGE_UNPINNED,
} as Record<'message' | 'updated' | 'deleted' | 'reaction' | 'embeds' | 'typing' | 'pinned' | 'unpinned', string>;

export function mediaUrl(address: string): Promise<string | null> {
  return (legacyMediaUrl as (value: string) => Promise<string | null>)(address);
}

// The old icon function draws its SVG with DOM calls; the React wrapper mounts
// the result, so the rebuild uses the same catalogue and stroke as the client
// it replaces instead of a second, drifting icon set.
export function createIcon(name: string, options?: { size?: number; weight?: number }): SVGElement {
  return (legacyIcon as (name: string, options?: unknown) => SVGElement)(name, options);
}

export interface VoiceParticipant {
  userId?: string;
  speaking?: boolean;
  connection?: string;
  muted?: boolean;
  displayName?: string | null;
  username?: string | null;
}

export interface VoiceDevice {
  id: string;
  label: string;
}

export interface VoiceSeat {
  channel: { id: string; name?: string; serverId?: string } | null;
  joined: boolean;
  muted: boolean;
  deafened: boolean;
  listenOnly?: boolean;
  connection: string;
  note?: string;
  participants: VoiceParticipant[];
  inputs: VoiceDevice[];
  outputs: VoiceDevice[];
  inputDeviceId: string;
  outputDeviceId: string;
  canChooseOutput: boolean;
  sharing: boolean;
  sharedScreens: Record<string, MediaStream>;
}

export interface VoiceSurface {
  subscribe(listener: () => void): () => void;
  current(): VoiceSeat;
  join(channel: { id: string; name?: string; serverId?: string; type?: string }): Promise<unknown>;
  leave(): Promise<unknown>;
  setMuted(muted: boolean): void;
  setDeafened(deafened: boolean): void;
  enableMic(): Promise<VoiceSeat>;
  refreshDevices(): Promise<VoiceSeat>;
  setInputDevice(deviceId: string): Promise<VoiceSeat>;
  setOutputDevice(deviceId: string): Promise<VoiceSeat>;
  stopScreenShare(): Promise<VoiceSeat>;
  setLocalUserId(id: string): void;
  capabilities(force?: boolean): Promise<{ enabled?: boolean }>;
}

export const voiceSession = voiceModule as unknown as VoiceSurface;
export const voiceStates = (voiceModule as unknown as {
  CONNECTION_STATES: Record<string, string>;
}).CONNECTION_STATES;

export interface EncryptedSurface {
  readRow(row: unknown, conversationId: string): Promise<unknown>;
  readRows(rows: unknown[], conversationId: string): Promise<unknown[]>;
  send(conversationId: string, payload: unknown, post: (body: unknown) => Promise<unknown>): Promise<unknown>;
  upload(conversationId: string, file: File, post: (file: File) => Promise<{ id: string }>): Promise<unknown>;
  conversationState(conversationId: string): Promise<unknown>;
}

export const encrypted = encryptedModule as unknown as EncryptedSurface;

// The old modules read the signed-in account from their own store. The
// rebuild is the authority on who is signed in, so it writes that answer
// here whenever the session changes.
export function syncLegacyAccount(user: LegacyAccount | null): void {
  const identityChanged = legacyState.user?.id !== user?.id;
  if (identityChanged) {
    realtime.disconnect();
    encryptedModule.reset();
    clearMediaCache();
  }
  legacyState.user = user ? { id: user.id, username: user.username, displayName: user.displayName } : null;
  legacyState.hasToken = !!user;
  if (user && identityChanged) realtime.connect();
}
