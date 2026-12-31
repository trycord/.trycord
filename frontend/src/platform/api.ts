// Normalize HTTP failures into ApiError so screens can use error codes.

import { runningInNativeShell } from '../features/native/instanceBridge';
import { isBackendFailure, signalBackendFailure } from './backendAvailability';
import { backendUrl } from './config';
import { readToken, rejectCurrentSession } from './token';

const REQUEST_TIMEOUT_MS = 25_000;

export class ApiError extends Error {
  readonly code: string;
  readonly status: number;
  readonly retryAfter: number;
  readonly details: unknown;

  constructor(code: string, message: string, status = 500, retryAfter = 0, details: unknown = null) {
    super(message || code);
    this.name = 'ApiError';
    this.code = code || 'INTERNAL';
    this.status = status;
    this.retryAfter = retryAfter;
    this.details = details;
  }
}

// What a status means when the server said nothing of its own. The server's
// own message always wins: it knows more than a status code does.
const BY_STATUS: Record<number, string> = {
  400: 'That request was not understood. Try again.',
  401: 'Your session has ended. Sign in again to continue.',
  403: "You don't have permission to do that.",
  404: "That's no longer there.",
  405: 'That cannot be done here.',
  409: 'Someone else got there first. Refresh and try again.',
  413: 'That file is too large.',
  415: 'That file is not a kind of file this accepts.',
  422: 'Some of that is not right. Check the details and try again.',
  429: 'Too many of those in a row. Wait a moment and try again.',
  500: 'Something went wrong on our side. It has been logged.',
  502: 'The server is not answering. Try again in a moment.',
  503: 'That is not available right now. Try again in a moment.',
  504: 'The server took too long to answer. Try again in a moment.',
};

interface ErrorEnvelope {
  error?: { code?: string; message?: string; details?: unknown };
  code?: string;
  message?: string;
  details?: unknown;
}

async function readError(res: Response): Promise<ApiError> {
  let parsed: ErrorEnvelope | null = null;
  try { parsed = (await res.json()) as ErrorEnvelope; } catch { /* the body was not json */ }
  const envelope = parsed?.error ?? parsed;
  const code = String(envelope?.code || 'INTERNAL');
  const message = String(envelope?.message || BY_STATUS[res.status] || 'Something went wrong.');
  const retryAfter = Number(res.headers.get?.('retry-after') || 0) || 0;
  return new ApiError(code, message, res.status, retryAfter, envelope?.details ?? null);
}

export type ChannelSlashCommand = {
  name: string;
  description: string | null;
  appName: string;
  options: { name: string; type: string; required: boolean; choices?: string[] }[];
};

export interface RequestOptions {
  cache?: RequestCache;
  body?: unknown;
  auth?: boolean;
  signal?: AbortSignal;
  timeoutMs?: number;
  expectedBackend?: string;
}

export async function request<T = unknown>(
  method: string,
  path: string,
  options: RequestOptions = {},
): Promise<T> {
  const backend = backendUrl();
  if (options.expectedBackend && backend !== options.expectedBackend) {
    throw new ApiError('INSTANCE_CHANGED', 'The selected instance changed. Reopen this page before saving.', 409);
  }
  const url = backend.replace(/\/+$/, '') + path;
  const headers: Record<string, string> = { Accept: 'application/json' };
  const token = options.auth === false ? null : readToken(backend);
  if (token) headers.Authorization = 'Bearer ' + token;

  let body: BodyInit | undefined;
  if (options.body instanceof FormData) {
    body = options.body;
  } else if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(options.body);
  }

  const controller = new AbortController();
  const timeoutMs = options.timeoutMs ?? REQUEST_TIMEOUT_MS;
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const onAbort = () => controller.abort();
  options.signal?.addEventListener('abort', onAbort, { once: true });

  try {
    const res = await fetch(url, {
      method,
      headers,
      body,
      signal: controller.signal,
      credentials: 'same-origin',
      ...(options.cache ? { cache: options.cache } : {}),
      // A chosen native instance must not forward a password/body to a second
      // address through a redirect. Web deployments retain their behavior.
      ...(runningInNativeShell() ? { redirect: 'error' as const } : {}),
    });
    if (!res.ok) {
      if (path !== '/api/health' && isBackendFailure(res.status)) signalBackendFailure(backend);
      const error = await readError(res);
      if (token && error.status === 401 && (error.code === 'AUTH_REQUIRED' || error.code === 'SESSION_REVOKED')) {
        if (error.code === 'AUTH_REQUIRED' && /^\/api\/admin\/pages(?:\/|$)/.test(path)) {
          // A route-specific refusal is not proof the account session ended.
          // Verify against the same origin and credential; never replay a write.
          try {
            const check = await fetch(backend.replace(/\/+$/, '') + '/api/users/me', {
              headers: { Accept: 'application/json', Authorization: 'Bearer ' + token },
              cache: 'no-store', credentials: 'same-origin', redirect: 'error', signal: controller.signal,
            });
            if (check.status === 401) {
              const reason = await readError(check);
              if (reason.code === 'AUTH_REQUIRED' || reason.code === 'SESSION_REVOKED') rejectCurrentSession(token, backend);
            }
          } catch { /* a failing connection cannot prove the token expired */ }
          throw new ApiError('DRAFT_AUTH', 'The instance refused this page operation. Your draft was not retried. Check the connection and try again.', 401);
        }
        rejectCurrentSession(token, backend);
      }
      throw error;
    }
    if (res.status === 204) return undefined as T;
    const text = await res.text();
    if (!text) return undefined as T;
    try {
      return JSON.parse(text) as T;
    } catch {
      return text as unknown as T;
    }
  } catch (error) {
    if (error instanceof ApiError) throw error;
    if (!options.signal?.aborted && path !== '/api/health') signalBackendFailure(backend);
    const aborted = error instanceof Error && error.name === 'AbortError';
    if (aborted) {
      throw new ApiError('TIMEOUT', 'The server took too long to answer. Try again.', 0);
    }
    throw new ApiError('NETWORK', 'Trycord cannot reach the instance right now. Check your connection and try again.', 0);
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener('abort', onAbort);
  }
}

// -- the contracts the first screens read --------------------------------------

export interface InstalledTheme {
  id: string;
  name: string;
  version: string;
  state?: string;
}
export interface InstanceThemes {
  active?: InstalledTheme | null;
  themes?: InstalledTheme[];
}

export interface SessionUser {
  id: string;
  username: string;
  displayName: string;
  createdAt?: string;
  isAdmin?: boolean;
}

export interface SessionAnswer {
  token: string;
  user: SessionUser;
}

export interface MfaChallenge {
  mfaRequired: true;
  challengeToken: string;
  expiresInSeconds: number;
}

export interface InstanceSummary {
  name?: string;
  version?: string;
}

export interface HealthSummary {
  status?: string;
  version?: string;
  database?: string;
}

export interface LocalisationLocale {
  code?: string;
  locale?: string;
  label?: string;
  name?: string;
  nativeName?: string;
}

export interface LocalisationLocalesAnswer {
  locales?: LocalisationLocale[];
}

export interface LocalisationPreference {
  locale?: string | null;
  language?: string | null;
}

// Only the fields the rebuild actually reads are named; the rest of the row
// is the server's to add without breaking this type.
export interface ServerSummary {
  id: string;
  name: string;
  slug?: string | null;
  description?: string | null;
  icon_url?: string | null;
  banner_url?: string | null;
  winter_decorations_2026?: boolean;
  member_count?: number;
  is_owner?: boolean;
  permissions?: string[];
}

// -- privacy, safety and appeals ----------------------------------------------

export type PrivacyScope = 'anyone' | 'friends' | 'nobody';

export interface PrivacySettings {
  friendRequests?: PrivacyScope;
  dms?: PrivacyScope;
  presence?: PrivacyScope;
  profileVisibility?: PrivacyScope;
  discoverable?: boolean;
}

export interface BlockedUser {
  id: string;
  username?: string;
  displayName?: string;
}

export interface ReportRow {
  id?: string;
  reason?: string;
  status?: string;
  targetType?: string;
  createdAt?: string;
}

export interface EligibleAppeal {
  actionId: string;
  actionType?: string;
  reason?: string;
  serverName?: string;
  createdAt?: string;
  appeal?: { status?: string } | null;
}

export interface MemberAppeal {
  id?: string;
  actionType?: string;
  targetType?: string;
  status?: string;
  reason?: string;
  createdAt?: string;
}

export interface PersonSummary {
  id: string;
  username?: string;
  displayName?: string;
}

export interface DmGroupPerson extends PersonSummary {
  role?: 'owner' | 'admin' | 'member';
}
export interface DmSummary {
  id: string;
  isGroup?: boolean;
  name?: string | null;
  memberCount?: number;
  updatedAt?: string;
  unreadCount?: number;
  lastMessage?: { content?: string; authorName?: string; authorId?: string } | null;
  peer?: PersonSummary | null;
  people?: PersonSummary[];
}

// A community member, as the members page sends it. Only the fields the
// rebuild reads are named; the rest of the row can grow without breaking it.
export interface ServerMember {
  id: string;
  username?: string;
  display_name?: string;
  displayName?: string;
  nickname?: string | null;
  avatar_url?: string | null;
  avatarUrl?: string | null;
  presence?: string | null;
  joined_at?: string | null;
  timeout_expires_at?: string | null;
  isOwner?: boolean;
  is_owner?: boolean;
  is_bot?: boolean;
  roles?: Array<{ id?: string; name?: string; color?: string | null; position?: number }>;
}

export interface ServerMemberPage {
  items: ServerMember[];
  total?: number;
  hasMore?: boolean;
}

// The server's voice roster for one channel.
export interface VoiceParticipant {
  id?: string;
  userId?: string;
  username?: string;
  displayName?: string;
  avatarUrl?: string | null;
  joinedAt?: string;
  muted?: boolean;
  deafened?: boolean;
  speaking?: boolean;
}

export interface FriendPerson extends PersonSummary {
  statusText?: string | null;
  presence?: string | null;
  avatarUrl?: string | null;
}

export interface FriendRequest {
  id: string;
  from?: PersonSummary | null;
  to?: PersonSummary | null;
  createdAt?: string;
}

export interface FriendRequests {
  incoming?: FriendRequest[];
  outgoing?: FriendRequest[];
}

export type ContinuumFriendAddress = { instanceId: string; userId: string };
export type ContinuumFriendSettings = { enabled: boolean; address: ContinuumFriendAddress | null };
export type ContinuumFriend = {
  id: string;
  direction: 'incoming' | 'outgoing';
  state: 'pending' | 'accepted' | 'removed';
  delivery: 'confirmed' | 'unconfirmed' | 'accepting';
  peer: ContinuumFriendAddress;
};

export interface DmAttachment {
  id?: string;
  filename?: string;
  content_type?: string;
  mime?: string;
  contentType?: string;
  name?: string;
  size?: number;
  url?: string;
}

export interface DmReaction {
  emoji?: string;
  count?: number;
  me?: boolean;
  mine?: boolean;
  users?: string[];
}

export interface MessageLinkEmbed {
  kind?: 'link' | 'image' | 'video' | 'code' | 'invite';
  url: string;
  siteName?: string | null;
  title?: string | null;
  description?: string | null;
  imageUrl?: string | null;
  videoUrl?: string | null;
  status?: string;
}

export interface BotMessageEmbed {
  kind: 'bot-card';
  title?: string;
  description?: string;
  fields?: ReadonlyArray<{ name: string; value: string }>;
}

export type MessageEmbed = MessageLinkEmbed | BotMessageEmbed;

export interface DmMessage {
  id: string;
  seq?: number | null;
  content?: string;
  createdAt?: string;
  editedAt?: string | null;
  authorId?: string;
  authorName?: string;
  authorAvatar?: string | null;
  authorIsBot?: boolean;
  threadRootId?: string | null;
  replyCount?: number;
  attachments?: DmAttachment[];
  reactions?: DmReaction[];
  embeds?: MessageEmbed[];
  pinned?: boolean;
  pending?: boolean;
  encrypted?: boolean;
  unreadable?: boolean;
}

export interface MessageThread {
  root: DmMessage;
  replies: DmMessage[];
}

export interface DmDetail extends DmSummary {
  people?: DmGroupPerson[];
  members?: DmGroupPerson[];
  messages?: DmMessage[];
  permissions?: Record<string, boolean>;
  myRole?: string;
  ownerId?: string;
  avatarUrl?: string | null;
}

export interface DmInvitation {
  id: string;
  conversationId: string;
  displayName?: string | null;
  name?: string | null;
  memberCount?: number;
  inviter?: PersonSummary | null;
  inviteeId?: string;
  status?: 'pending' | 'accepted' | 'declined' | 'cancelled';
}

export interface SessionRow {
  jti?: string;
  label?: string;
  userAgent?: string;
  current?: boolean;
  createdAt?: string;
}

export interface Wellbeing {
  dndEnabled?: boolean;
  quietHoursOn?: boolean;
  quietStart?: number;
  quietEnd?: number;
}

export interface NotificationPrefsAnswer {
  global?: Record<string, boolean>;
  server?: Record<string, boolean> | null;
  categories?: string[];
}

export interface ChannelVoiceOccupant {
  userId: string;
  username?: string | null;
  displayName?: string | null;
  avatarUrl?: string | null;
  muted?: boolean;
  deafened?: boolean;
}

export interface ChannelRow {
  id: string;
  name: string;
  type?: string;
  topic?: string | null;
  category_id?: string | null;
  position?: number;
  slow_mode?: number;
  participants?: ChannelVoiceOccupant[];
}

export interface ChannelTree {
  categories?: unknown[];
  channels?: ChannelRow[];
}

export interface AppealDraft {
  actionId: string;
  reason?: string;
  kind?: 'ATTACHMENT' | 'NOTE';
  referenceId?: string;
}

export interface DeletionRequest {
  id: string;
  status: string;
  requestedAt?: string;
  reviewedAt?: string | null;
  processedAt?: string | null;
  cancelledAt?: string | null;
}

export const Api = {
  continuumFriendSettings: (signal?: AbortSignal) =>
    request<ContinuumFriendSettings>('GET', '/api/continuum/social/me', { signal, cache: 'no-store' }),
  setContinuumFriends: (enabled: boolean) =>
    request<ContinuumFriendSettings>('PUT', '/api/continuum/social/me', { body: { enabled } }),
  continuumFriends: (signal?: AbortSignal) =>
    request<ContinuumFriend[]>('GET', '/api/continuum/social/friends', { signal, cache: 'no-store' }),
  sendContinuumFriend: (body: ContinuumFriendAddress) =>
    request<ContinuumFriend>('POST', '/api/continuum/social/friends', { body, timeoutMs: 12000 }),
  actContinuumFriend: (id: string, action: 'accept' | 'remove') =>
    request<ContinuumFriend>('POST', '/api/continuum/social/friends/' + encodeURIComponent(id) + '/' + action, { timeoutMs: 12000 }),

  instance: () => request<InstanceSummary>('GET', '/api/instance', { auth: false }),
  health: () => request<HealthSummary>('GET', '/api/health', { auth: false }),
  localisationLocales: () =>
    request<LocalisationLocalesAnswer | LocalisationLocale[]>('GET', '/api/localisation/locales'),
  localisationPreference: () =>
    request<LocalisationPreference>('GET', '/api/localisation/preference'),
  setLocalisationPreference: (body: { locale: string | null }) =>
    request<LocalisationPreference>('PUT', '/api/localisation/preference', { body }),
  login: (body: { username: string; password: string }) =>
    request<SessionAnswer | MfaChallenge>('POST', '/api/auth/login', { body, auth: false }),
  verifySecondFactor: (body: { challengeToken: string; code: string }) =>
    request<SessionAnswer>('POST', '/api/auth/2fa/verify', { body, auth: false }),
  logout: () => request<unknown>('POST', '/api/auth/logout'),
  me: () => request<SessionUser>('GET', '/api/users/me'),
  recoveryEmailAccount: (signal?: AbortSignal) => request<{ email?: string | null; emailVerified?: boolean }>('GET', '/api/users/me', { signal }),
  servers: () => request<ServerSummary[]>('GET', '/api/servers'),
  server: (id: string) => request<ServerSummary>('GET', '/api/servers/' + encodeURIComponent(id)),

  voiceParticipants: (channelId: string) =>
    request<VoiceParticipant[]>('GET', '/api/voice/channels/' + encodeURIComponent(channelId) + '/participants'),
  disconnectVoiceParticipant: (channelId: string, userId: string) =>
    request<{ disconnected: boolean }>('POST', '/api/voice/channels/' + encodeURIComponent(channelId)
      + '/moderate/' + encodeURIComponent(userId), { body: { disconnect: true } }),

  moderateMember: (serverId: string, action: 'kick' | 'ban' | 'timeout', body: {
    userId: string; reason?: string; minutes?: number;
  }) => request<unknown>('POST', '/api/servers/' + encodeURIComponent(serverId) + '/' + action, { body }),
  serverMembers: (id: string, options?: { limit?: number; offset?: number; q?: string; userId?: string; signal?: AbortSignal }) => {
    const params = new URLSearchParams();
    if (options?.limit !== undefined) params.set('limit', String(options.limit));
    if (options?.offset) params.set('offset', String(options.offset));
    if (options?.q) params.set('q', options.q);
    if (options?.userId) params.set('userId', options.userId);
    const query = params.toString();
    return request<ServerMemberPage>('GET', '/api/servers/' + encodeURIComponent(id)
      + '/members' + (query ? '?' + query : ''), { signal: options?.signal });
  },

  memberPresence: (ids: string[]) =>
    request<Record<string, string | null>>('GET', '/api/users/presence?ids=' + encodeURIComponent(ids.join(','))),

  friends: () => request<FriendPerson[]>('GET', '/api/friends'),
  friendRequests: () => request<FriendRequests>('GET', '/api/friends/requests'),
  sendFriendRequest: (userId: string) =>
    request<{ id?: string; status?: string; autoAccepted?: boolean }>('POST', '/api/friends/requests', { body: { userId } }),
  acceptFriendRequest: (id: string) =>
    request<unknown>('POST', '/api/friends/requests/' + encodeURIComponent(id) + '/accept'),
  declineFriendRequest: (id: string) =>
    request<unknown>('POST', '/api/friends/requests/' + encodeURIComponent(id) + '/decline'),
  cancelFriendRequest: (id: string) =>
    request<unknown>('DELETE', '/api/friends/requests/' + encodeURIComponent(id)),
  removeFriend: (userId: string) =>
    request<unknown>('DELETE', '/api/friends/' + encodeURIComponent(userId)),
  searchUsers: (query: string) =>
    request<FriendPerson[]>('GET', '/api/users/search?q=' + encodeURIComponent(query)),
  createDm: (userId: string) =>
    request<{ id: string }>('POST', '/api/dms', { body: { userId } }),

  instanceThemes: () => request<InstanceThemes>('GET', '/api/themes'),
  exportInstanceTheme: (id: string) => request<unknown>('GET', '/api/themes/' + encodeURIComponent(id) + '/export'),
  installInstanceTheme: (theme: unknown) => request<unknown>('POST', '/api/themes/import', { body: { theme } }),
  rollbackInstanceTheme: () => request<unknown>('POST', '/api/themes/rollback', { body: {} }),

  privacy: () => request<PrivacySettings>('GET', '/api/me/privacy'),
  setPrivacy: (body: Partial<PrivacySettings>) =>
    request<PrivacySettings>('PATCH', '/api/me/privacy', { body }),
  blockUser: (userId: string) => request<unknown>('POST', '/api/me/blocks', { body: { userId } }),
  blocks: () => request<BlockedUser[]>('GET', '/api/me/blocks'),
  unblockUser: (userId: string) =>
    request<unknown>('DELETE', '/api/me/blocks/' + encodeURIComponent(userId)),
  myReports: () => request<ReportRow[]>('GET', '/api/reports/mine'),

  eligibleAppeals: () => request<EligibleAppeal[]>('GET', '/api/appeals/eligible'),
  myAppeals: () => request<MemberAppeal[]>('GET', '/api/appeals/mine'),
  appeals: (body: AppealDraft) => request<unknown>('POST', '/api/appeals', { body }),

  deletionRequest: () => request<{ request: DeletionRequest | null }>('GET', '/api/account/deletion'),
  requestDeletion: (body: { password: string; confirm: 'DELETE'; reason?: string }) =>
    request<{ request: DeletionRequest }>('POST', '/api/account/deletion', { body }),
  cancelDeletion: () =>
    request<{ request: DeletionRequest }>('POST', '/api/account/deletion/cancel'),
  exportMyData: (format?: string) =>
    request<unknown>('GET', '/api/me/export' + (format ? '?format=' + encodeURIComponent(format) : '')),

  dms: () => request<DmSummary[]>('GET', '/api/dms'),
  createDmGroup: (name: string, userIds: string[]) =>
    request<DmDetail>('POST', '/api/dms/groups', { body: { name, userIds } }),
  inviteDmGroup: (id: string, userId: string) =>
    request<DmInvitation>('POST', '/api/dms/' + encodeURIComponent(id) + '/invites', { body: { userId } }),
  cancelDmGroupInvite: (id: string, inviteId: string) =>
    request<DmInvitation>('DELETE', '/api/dms/' + encodeURIComponent(id) + '/invites/' + encodeURIComponent(inviteId)),
  renameDmGroup: (id: string, name: string) =>
    request('PATCH', '/api/dms/' + encodeURIComponent(id), { body: { name } }),
  uploadDmGroupAvatar: (id: string, file: File) => {
    const form = new FormData();
    form.append('file', file);
    return request('POST', '/api/dms/' + encodeURIComponent(id) + '/avatar', { body: form });
  },
  removeDmGroupAvatar: (id: string) =>
    request('DELETE', '/api/dms/' + encodeURIComponent(id) + '/avatar'),
  addDmGroupMember: (id: string, userId: string) =>
    request('POST', '/api/dms/' + encodeURIComponent(id) + '/members', { body: { userId } }),
  removeDmGroupMember: (id: string, userId: string) =>
    request('DELETE', '/api/dms/' + encodeURIComponent(id) + '/members/' + encodeURIComponent(userId)),
  leaveDmGroup: (id: string) =>
    request('DELETE', '/api/dms/' + encodeURIComponent(id) + '/members'),
  setDmGroupRole: (id: string, userId: string, role: 'admin' | 'member') =>
    request('PATCH', '/api/dms/' + encodeURIComponent(id) + '/members/' + encodeURIComponent(userId), { body: { role } }),
  transferDmGroup: (id: string, userId: string) =>
    request('POST', '/api/dms/' + encodeURIComponent(id) + '/transfer', { body: { userId } }),
  dmInvites: () => request<DmInvitation[]>('GET', '/api/dms/invites'),
  acceptDmInvite: (id: string) =>
    request<{ conversation?: { id?: string } }>('POST', '/api/dms/invites/' + encodeURIComponent(id) + '/accept'),
  declineDmInvite: (id: string) =>
    request<unknown>('POST', '/api/dms/invites/' + encodeURIComponent(id) + '/decline'),
  dm: (id: string) => request<DmDetail>('GET', '/api/dms/' + encodeURIComponent(id)),
  dmMessages: (id: string, options?: { before?: string; after?: number; limit?: number }) => {
    const params = new URLSearchParams();
    if (options?.before) params.set('before', options.before);
    if (options?.after !== undefined) params.set('after', String(options.after));
    if (options?.limit) params.set('limit', String(options.limit));
    const query = params.toString();
    return request<DmMessage[]>('GET', '/api/dms/' + encodeURIComponent(id) + '/messages'
      + (query ? '?' + query : ''));
  },
  dmThread: (id: string, messageId: string) =>
    request<MessageThread>('GET', '/api/dms/' + encodeURIComponent(id) + '/messages/'
      + encodeURIComponent(messageId) + '/thread'),
  sendDm: (id: string, body: unknown) =>
    request<DmMessage>('POST', '/api/dms/' + encodeURIComponent(id) + '/messages', { body }),
  updateDm: (id: string, messageId: string, body: unknown) =>
    request<DmMessage>('PATCH', '/api/dms/' + encodeURIComponent(id) + '/messages/'
      + encodeURIComponent(messageId), { body }),
  deleteDm: (id: string, messageId: string) =>
    request<unknown>('DELETE', '/api/dms/' + encodeURIComponent(id) + '/messages/'
      + encodeURIComponent(messageId)),
  reactDm: (id: string, messageId: string, emoji: string) =>
    request<{ reactions?: DmReaction[] }>('POST', '/api/dms/' + encodeURIComponent(id)
      + '/messages/' + encodeURIComponent(messageId) + '/reactions', { body: { emoji } }),
  unreactDm: (id: string, messageId: string, emoji: string) =>
    request<{ reactions?: DmReaction[] }>('DELETE', '/api/dms/' + encodeURIComponent(id)
      + '/messages/' + encodeURIComponent(messageId) + '/reactions/' + encodeURIComponent(emoji)),
  uploadDmAttachment: (id: string, file: File) => {
    const form = new FormData();
    form.append('file', file);
    return request<{ attachment: { id: string } }>('POST', '/api/dms/' + encodeURIComponent(id) + '/attachments', { body: form })
      .then(({ attachment }) => attachment);
  },
  markChannelRead: (channelId: string, readAt: string) =>
    request('POST', '/api/search/read-cursor', { body: { channelId, readAt } }),
  dmRead: (id: string) => request<unknown>('POST', '/api/dms/' + encodeURIComponent(id) + '/read'),
  dmPins: (id: string) => request<DmMessage[]>('GET', '/api/dms/' + encodeURIComponent(id) + '/pins'),
  pinDm: (id: string, messageId: string) =>
    request<unknown>('POST', '/api/dms/' + encodeURIComponent(id) + '/pins', { body: { messageId } }),
  unpinDm: (id: string, messageId: string) =>
    request<unknown>('DELETE', '/api/dms/' + encodeURIComponent(id) + '/pins/' + encodeURIComponent(messageId)),

  sessions: () => request<{ sessions?: SessionRow[] } | SessionRow[]>('GET', '/api/auth/sessions'),
  revokeSession: (jti: string) =>
    request<unknown>('POST', '/api/auth/sessions/revoke', { body: { jti } }),
  revokeOtherSessions: () =>
    request<{ token?: string; user?: SessionUser }>('POST', '/api/auth/sessions/revoke-others'),
  revokeAllSessions: () => request<unknown>('POST', '/api/auth/sessions/revoke-all'),
  changePassword: (body: { currentPassword: string; newPassword: string }) =>
    request<{ token: string }>('POST', '/api/auth/change-password', { body }),
  changeRecoveryEmail: (body: { currentPassword: string; newEmail: string }) =>
    request<{ ok: boolean }>('POST', '/api/auth/change-email', { body }),
  twoFactorStatus: () => request<{ enabled: boolean }>('GET', '/api/auth/2fa/status'),
  twoFactorSetup: (password: string) =>
    request<{ secret: string }>('POST', '/api/auth/2fa/setup', { body: { password } }),
  twoFactorEnable: (password: string, code: string) =>
    request<{ recoveryCodes: string[] }>('POST', '/api/auth/2fa/enable', { body: { password, code } }),
  twoFactorDisable: (password: string, code: string) =>
    request<{ ok: boolean }>('POST', '/api/auth/2fa/disable', { body: { password, code } }),
  twoFactorRecoveryCodes: (password: string) =>
    request<{ recoveryCodes: string[] }>('POST', '/api/auth/2fa/recovery-codes', { body: { password } }),

  wellbeing: () => request<Wellbeing>('GET', '/api/me/wellbeing'),
  setWellbeing: (body: Partial<Wellbeing>) =>
    request<Wellbeing>('PATCH', '/api/me/wellbeing', { body }),
  notificationPrefs: (serverId?: string) =>
    request<NotificationPrefsAnswer>('GET', '/api/me/notification-prefs'
      + (serverId ? '?serverId=' + encodeURIComponent(serverId) : '')),
  setNotificationPrefs: (body: Record<string, unknown>) =>
    request<NotificationPrefsAnswer>('PATCH', '/api/me/notification-prefs', { body }),
  mutes: () => request<string[]>('GET', '/api/mutes'),
  muteChannel: (channelId: string) =>
    request<unknown>('POST', '/api/mutes', { body: { channelId } }),
  unmuteChannel: (channelId: string) =>
    request<unknown>('DELETE', '/api/mutes/' + encodeURIComponent(channelId)),
  channels: (serverId: string) =>
    request<ChannelTree>('GET', '/api/servers/' + encodeURIComponent(serverId) + '/channels'),

  channelPermissions: (serverId: string, channelId: string) =>
    request<{ effective: string[] }>('GET', '/api/servers/' + encodeURIComponent(serverId)
      + '/channels/' + encodeURIComponent(channelId) + '/overrides'),
  channelMessages: (channelId: string, options?: { before?: string; after?: number; limit?: number }) => {
    const params = new URLSearchParams();
    if (options?.before) params.set('before', options.before);
    if (options?.after !== undefined) params.set('after', String(options.after));
    if (options?.limit) params.set('limit', String(options.limit));
    const query = params.toString();
    return request<DmMessage[]>('GET', '/api/channels/' + encodeURIComponent(channelId) + '/messages'
      + (query ? '?' + query : ''));
  },
  channelSlashCommands: (channelId: string, signal: AbortSignal) =>
    request<{ commands: ChannelSlashCommand[] }>('GET', '/api/channels/' + encodeURIComponent(channelId)
      + '/messages/slash-commands', { signal, cache: 'no-store', timeoutMs: 5000 }),
  channelThread: (id: string, messageId: string) =>
    request<MessageThread>('GET', '/api/channels/' + encodeURIComponent(id) + '/messages/'
      + encodeURIComponent(messageId) + '/thread'),
  sendChannelMessage: (channelId: string, body: unknown) =>
    request<DmMessage>('POST', '/api/channels/' + encodeURIComponent(channelId) + '/messages', { body }),
  updateChannelMessage: (channelId: string, messageId: string, body: unknown) =>
    request<DmMessage>('PATCH', '/api/channels/' + encodeURIComponent(channelId) + '/messages/'
      + encodeURIComponent(messageId), { body }),
  deleteChannelMessage: (channelId: string, messageId: string) =>
    request<unknown>('DELETE', '/api/channels/' + encodeURIComponent(channelId) + '/messages/'
      + encodeURIComponent(messageId)),
  reactChannel: (channelId: string, messageId: string, emoji: string) =>
    request<{ reactions?: DmReaction[] }>('POST', '/api/channels/' + encodeURIComponent(channelId)
      + '/messages/' + encodeURIComponent(messageId) + '/reactions', { body: { emoji } }),
  unreactChannel: (channelId: string, messageId: string, emoji: string) =>
    request<{ reactions?: DmReaction[] }>('DELETE', '/api/channels/' + encodeURIComponent(channelId)
      + '/messages/' + encodeURIComponent(messageId) + '/reactions/' + encodeURIComponent(emoji)),
  uploadChannelAttachment: (channelId: string, file: File) => {
    const form = new FormData();
    form.append('file', file);
    return request<{ attachment: { id: string } }>('POST', '/api/channels/' + encodeURIComponent(channelId) + '/attachments', { body: form })
      .then(({ attachment }) => attachment);
  },
  listPins: (serverId: string, channelId: string) =>
    request<DmMessage[]>('GET', '/api/servers/' + encodeURIComponent(serverId)
      + '/channels/' + encodeURIComponent(channelId) + '/pins'),
  pinMessage: (serverId: string, channelId: string, messageId: string) =>
    request<unknown>('POST', '/api/servers/' + encodeURIComponent(serverId)
      + '/channels/' + encodeURIComponent(channelId) + '/pins', { body: { messageId } }),
  unpinMessage: (serverId: string, channelId: string, messageId: string) =>
    request<unknown>('DELETE', '/api/servers/' + encodeURIComponent(serverId)
      + '/channels/' + encodeURIComponent(channelId) + '/pins/' + encodeURIComponent(messageId)),
};
