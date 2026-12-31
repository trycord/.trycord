import { request, type ServerSummary, type SessionUser } from './api';
import { appealActionId, appealTicketPath, SUPPORT_TICKETS_PATH } from './supportLinks';

const id = encodeURIComponent;
const query = (fields: Record<string, string>) => '?' + new URLSearchParams(fields).toString();
export interface SearchRow {
  id: string;
  kind?: string;
  title?: string;
  content?: string;
  created_at?: string;
  updated_at?: string;
  server_id: string;
  space_id?: string | null;
  server_name?: string;
  channel_id?: string;
  channel_name?: string;
  author_name?: string;
  author_display?: string;
  context?: { id: string; authorName?: string; content?: string }[];
}
export interface DiscoveryRow extends ServerSummary { channel_count?: number; is_public?: boolean; is_discoverable?: boolean }
export type PresenceChoice = 'online' | 'idle' | 'dnd' | 'invisible';
export type ProfileDecoration = 'ember' | 'dusk' | null;
export type SpaceAudience = 'public' | 'friends' | 'private';
export type SpaceWidget = { id: string; kind: 'text' | 'link'; title: string; content: string; audience?: SpaceAudience };
export type PersonalSpace = { version: 1; layout: 'stack' | 'grid'; palette: 'obsidian' | 'cinder' | 'mist'; widgets: SpaceWidget[] };
export interface ProfileRow extends SessionUser {
  bio?: string | null;
  profileTags?: string[];
  /** Deprecated field on older instances. Carries interest tags, not earned badges. */
  profileBadges?: string[];
  earnedBadges?: string[];
  decoration?: ProfileDecoration;
  personalSpace?: PersonalSpace;
  statusText?: string | null;
  avatarUrl?: string | null;
  bannerUrl?: string | null;
  presence?: string | null;
  isBot?: boolean;
  relation?: string;
  blockedByViewer?: boolean;
  mutualFriendCount?: number;
  sharedCommunities?: Array<{ id: string; name: string }>;
}
export interface NotificationRow {
  id: string;
  type: string;
  title?: string;
  body?: string;
  detail?: string | null;
  actor?: { username?: string; displayName?: string } | null;
  createdAt?: string;
  readAt?: string | null;
  referenceId?: string;
  context?: { serverId?: string; channelId?: string; conversationId?: string; messageId?: string };
}
export type CommunityInvitePreview = { server: (DiscoveryRow & { created_at?: string; online_count?: number; is_member?: boolean }) | null; invite?: { code: string; state: string } };
export interface InviteRow { id: string; code: string; uses?: number; maxUses?: number; max_uses?: number; revoked?: boolean; expiresAt?: string; expires_at?: string }
export interface RoleRow { id: string; name: string; color?: string | null; position?: number; permissions?: string[]; is_default?: boolean | number; heldByCaller?: boolean }
export interface CategoryRow { id: string; name: string; position?: number }
export interface CommunityDetails extends DiscoveryRow { permissions?: string[]; is_owner?: boolean; federated?: boolean }
const server = (serverId: string) => '/api/servers/' + id(serverId);

export interface ChannelEdit {
  name: string;
  type?: string;
  topic: string;
  categoryId: string | null;
  slowMode?: number;
}

export const PagesApi = {
  search: (q: string, serverId: string, signal?: AbortSignal) =>
    request<SearchRow[]>('GET', '/api/search' + query({ q, limit: '35', ...(serverId ? { serverId } : {}) }), { signal }),
  discover: (q: string, page: number, signal?: AbortSignal) =>
    request<{ items: DiscoveryRow[]; pages: number; total: number }>('GET', '/api/discover/servers' + query({ q, page: String(page), limit: '12' }), { auth: false, signal }),
  joinPublic: (serverId: string) => request('POST', '/api/discover/servers/' + id(serverId) + '/join'),
  createCommunity: (body: { name: string; description: string; isPublic?: boolean; isDiscoverable?: boolean }) =>
    request<{ serverId: string; channelId?: string }>('POST', '/api/servers', { body }),
  notifications: (signal?: AbortSignal, before = '', category?: 'mention') =>
    request<{ items: NotificationRow[]; unreadCount: number; unreadByCategory?: Record<string, number>; nextCursor?: string | null }>('GET',
      '/api/notifications' + query({ limit: '30', ...(before ? { before } : {}), ...(category ? { category } : {}) }), { signal }),
  markRead: (notification: string) => request('POST', '/api/notifications/' + id(notification) + '/read'),
  markAllRead: () => request('POST', '/api/notifications/read-all'),
  profile: (userId: string, signal?: AbortSignal) => request<ProfileRow>('GET', '/api/users/' + id(userId), { signal }),
  me: (signal?: AbortSignal) => request<ProfileRow>('GET', '/api/users/me', { signal }),
  setPresence: (status: PresenceChoice) =>
    request<{ status: PresenceChoice }>('PATCH', '/api/users/me/presence', { body: { status } }),
  updateProfile: (body: { displayName: string; bio: string; statusText: string } | { profileTags: string[] } | { profileBadges: string[] } | { decoration: ProfileDecoration }) =>
    request<ProfileRow>('PATCH', '/api/users/me', { body }),
  publishPersonalSpace: (body: PersonalSpace) => request<PersonalSpace>('PUT', '/api/users/me/personal-space', { body }),
  profilePhoto: (kind: 'avatar' | 'banner', file: File | null) => {
    const path = '/api/users/me/' + kind;
    if (!file) return request('DELETE', path);
    const body = new FormData();
    body.append('file', file);
    return request('POST', path, { body });
  },
  community: (serverId: string, signal?: AbortSignal) => request<CommunityDetails>('GET', server(serverId), { signal }),
  updateCommunity: (serverId: string, body: { name: string; description: string; isPublic?: boolean; isDiscoverable?: boolean; federated?: boolean; winterDecorations2026?: boolean }) =>
    request<CommunityDetails>('PATCH', server(serverId), { body }),
  categories: (serverId: string, signal?: AbortSignal) =>
    request<CategoryRow[]>('GET', server(serverId) + '/categories', { signal }),
  createCategory: (serverId: string, name: string) =>
    request('POST', server(serverId) + '/categories', { body: { name } }),
  renameCategory: (serverId: string, categoryId: string, name: string) =>
    request('PATCH', server(serverId) + '/categories/' + id(categoryId), { body: { name } }),
  saveChannel: (serverId: string, channelId: string | null, body: ChannelEdit) =>
    request(channelId ? 'PATCH' : 'POST',
      server(serverId) + '/channels' + (channelId ? '/' + id(channelId) : ''), { body }),
  roles: (serverId: string, signal?: AbortSignal) =>
    request<RoleRow[]>('GET', server(serverId) + '/roles', { signal }),
  createRole: (serverId: string, name: string) =>
    request('POST', server(serverId) + '/roles', { body: { name } }),
  renameRole: (serverId: string, roleId: string, name: string) =>
    request('PATCH', server(serverId) + '/roles/' + id(roleId), { body: { name } }),
  invites: (serverId: string, signal?: AbortSignal) =>
    request<InviteRow[]>('GET', server(serverId) + '/invites', { signal }),
  createInvite: (serverId: string) => request('POST', server(serverId) + '/invites', { body: {} }),
  revokeInvite: (serverId: string, inviteId: string) => request('DELETE', server(serverId) + '/invites/' + id(inviteId)),
  invitePreview: (code: string, signal?: AbortSignal) =>
    request<CommunityInvitePreview>('GET', '/api/invites/' + id(code) + '/preview', { signal }),
  acceptInvite: (code: string) =>
    request<{ id?: string; serverId?: string; server?: { id: string } }>('POST', '/api/invites/' + id(code) + '/join'),
};

export function communityRoute(serverId: string, channelId?: string) {
  const root = '/server/' + id(serverId);
  return channelId ? root + '/channel/' + id(channelId) : root;
}

export function notificationRoute(row: NotificationRow) {
  const ctx = row.context;
  if (ctx?.serverId && ctx.channelId) {
    const room = communityRoute(ctx.serverId, ctx.channelId);
    return ctx.messageId && (row.type === 'mention' || row.type === 'reply') ? room + '?message=' + id(ctx.messageId) : room;
  }
  if (ctx?.conversationId) return '/dms/' + id(ctx.conversationId);
  if (row.type === 'dm' && row.referenceId) return '/dms/' + id(row.referenceId);
  if (row.type === 'community_invite' && row.referenceId) return '/invite/' + id(row.referenceId);
  if (row.type === 'friend_request' || row.type === 'friend_accept') return '/friends';
  if (row.type === 'moderation_action' || row.type === 'moderation_warning')
    return appealActionId(row.referenceId) ? appealTicketPath(row.referenceId) : SUPPORT_TICKETS_PATH;
  if (row.type === 'appeal_update') return SUPPORT_TICKETS_PATH;
  return null;
}
