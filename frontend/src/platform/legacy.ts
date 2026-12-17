// Bridge the shared realtime, media, and encryption modules without changing their protocols.

// @ts-ignore -- the established modules are plain JavaScript without declarations.
import { State as legacyState } from '../../packages/store.js';
// @ts-ignore -- the established modules are plain JavaScript without declarations.
import * as encryptedModule from '../../js/ui/encrypted.js';

// @ts-ignore -- the already-shipped E2EE operations are JavaScript.
import { createDevice, deviceFromBackup } from '../../packages/e2ee/index.js';
// @ts-ignore -- these are pure validators for the classic theme format.
import { validateThemePackage } from '../../packages/theme.js';

export const validateClassicTheme = validateThemePackage as (raw: unknown) => {
  theme: { schemaVersion: number; name: string; version: string; tokens: Record<string, string> } | null;
  problems: string[];
};

// @ts-ignore -- the legacy nav helper is a JavaScript module.
import { setBase as legacySetBase } from '../../packages/nav.js';
// @ts-ignore -- shared JavaScript module.
export { setSessionBackend as setSharedBackend } from '../../packages/config.js';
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
  relayFrame(type: 'relay:watch' | 'relay:input' | 'relay:leave', data: Record<string, unknown>): void;
  isOpen(): boolean;
}

export const realtime = realtimeModule as unknown as RealtimeSurface;

// The DM event names the gateway sends, read from the established catalogue.
// The cast is the bridge boundary: the module is JavaScript, and these five
// names are the ones its DM frames use.
const events = (realtimeModule as unknown as { EVENTS: Record<string, string> }).EVENTS;
export const presenceEvent = events.PRESENCE ?? 'presence';
export const notificationEvent = events.NOTIFICATION ?? 'notification';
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
  provider?: string | null;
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
  shareStream?: MediaStream | null;
  sharedScreens: Record<string, MediaStream>;
  sharedCameras?: Record<string, MediaStream>;
  cameraAllowed?: boolean;
  cameraStream?: MediaStream | null;
}

export interface VoiceSurface {
  callVisualLevel(channelId: string): number;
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
  canShareScreen(): boolean;
  canUseCamera(): boolean;
  startCamera(): Promise<VoiceSeat>;
  stopCamera(): Promise<VoiceSeat>;
  startScreenShare(): Promise<VoiceSeat>;
  stopScreenShare(): Promise<VoiceSeat>;
  setLocalUserId(id: string): void;
  capabilities(force?: boolean): Promise<{ enabled?: boolean; screenSharing?: boolean } | null>;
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

const keyChangeEvent = (realtimeModule as unknown as { E2EE_EVENTS: { KEY_CHANGE: string } }).E2EE_EVENTS.KEY_CHANGE;

export const conversationEncryption = {
  async status(id: string): Promise<string | null> {
    const current = await encrypted.conversationState(id) as { state?: unknown } | null;
    return typeof current?.state === 'string' ? current.state : null;
  },
  watch(id: string, callback: () => void) {
    return realtime.on(keyChangeEvent, event => {
      const row = event as { conversationId?: string; conversation_id?: string };
      if (String(row.conversationId || row.conversation_id || '') === id) callback();
    });
  },
  async enable(id: string) {
    const open = await encryptedModule.ready();
    if (!open) throw new Error('No signed-in device is available.');
    await open.publishConversationKey(id);
    return conversationEncryption.status(id);
  },
};

export interface EncryptionDevice {
  id: string;
  label: string;
  keyFingerprint?: string;
  revoked?: boolean;
  recoveryEnabled?: boolean;
}

function requireEncryptionAccount(viewerId: string): void {
  if (!viewerId || legacyState.user?.id !== viewerId) throw new Error('Your signed-in account changed.');
}

async function currentEncryptionClient(viewerId: string) {
  requireEncryptionAccount(viewerId);
  const open = await encryptedModule.client();
  requireEncryptionAccount(viewerId);
  return open;
}

export const encryptionSettings = {
  async inspect(viewerId: string) {
    const open = await currentEncryptionClient(viewerId);
    const device = open.device;
    const answer = await open.api.listDevices();
    requireEncryptionAccount(viewerId);
    return {
      local: device ? { id: String(device.id), label: String(device.label), fingerprint: String(await device.fingerprint()) } : null,
      devices: (Array.isArray(answer?.devices) ? answer.devices : []) as EncryptionDevice[],
    };
  },
  async register(viewerId: string) {
    requireEncryptionAccount(viewerId);
    await encryptedModule.ready();
    requireEncryptionAccount(viewerId);
  },
  async reveal(viewerId: string) {
    const open = await currentEncryptionClient(viewerId);
    if (!open.device?.recoveryKey) throw new Error('No recovery key is available in this browser.');
    return String(open.device.recoveryKey);
  },
  async backup(viewerId: string) {
    const open = await currentEncryptionClient(viewerId);
    if (!open.device) throw new Error('No device is registered in this browser.');
    await open.backup();
    requireEncryptionAccount(viewerId);
  },
  async revoke(viewerId: string, deviceId: string) {
    const open = await currentEncryptionClient(viewerId);
    if (open.device?.id === deviceId) throw new Error('Use another browser to revoke this device.');
    await open.api.revokeDevice(deviceId);
    requireEncryptionAccount(viewerId);
  },
  async safety(viewerId: string, peerId: string) {
    const open = await currentEncryptionClient(viewerId);
    const result = await open.api.safetyNumber(peerId);
    requireEncryptionAccount(viewerId);
    const digits = String(result?.digits || '');
    if (!digits) throw new Error('No safety number is available.');
    return { digits, display: String(result.display || digits) };
  },
  async recover(viewerId: string, recoveryKey: string) {
    const open = await currentEncryptionClient(viewerId);
    if (open.device) throw new Error('Recover in a browser with no registered local device.');
    const material = await open.openBackup(recoveryKey);
    requireEncryptionAccount(viewerId);
    if (!material) throw new Error('This account does not have a key backup.');
    const newDevice = await createDevice({ userId: viewerId,
      label: encryptedModule.deviceLabel() + ' (recovered)', recoveryKey });
    requireEncryptionAccount(viewerId);
    await open.recover({ userId: viewerId, sourceDeviceId: material.deviceId, sourceKeys: deviceFromBackup(material), newDevice });
    requireEncryptionAccount(viewerId);
    await open.adoptDevice(newDevice);
    requireEncryptionAccount(viewerId);
    // Recovery registers the public identity. Complete the same prekey
    // publication sequence the classic recovery page used.
    await open.register();
    requireEncryptionAccount(viewerId);
    await open.publishPrekeys();
    requireEncryptionAccount(viewerId);
  },
};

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

// The existing page source format is shared between the classic and React dashboards.
// @ts-ignore -- these pure, existing validators are plain JavaScript.
import { blocksToSource, sourceToBlocks } from '../../js/features/pageSource.js';
// @ts-ignore -- shared prose validation used by both admin editors.
import { pageOperatorPrompts } from '../../js/features/pageOperatorPrompts.js';
type PublicPageBlock = Record<string, unknown> & { type: string };
export const pageSourceFormat = {
  decode: sourceToBlocks as (source: string) => { blocks: PublicPageBlock[]; errors: Array<{ line?: number; message?: string } | string> },
  encode: blocksToSource as (blocks: PublicPageBlock[]) => string,
  operatorPrompts: pageOperatorPrompts as (blocks: PublicPageBlock[]) => number[],
};
