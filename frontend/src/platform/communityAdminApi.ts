import { request } from './api';

const id = encodeURIComponent;
const root = (server: string) => '/api/servers/' + id(server);
const role = (server: string, roleId: string) => root(server) + '/roles/' + id(roleId);
const scope = (server: string, kind: 'channels' | 'categories', target: string) => root(server) + '/' + kind + '/' + id(target);
const moderation = (server: string) => root(server) + '/moderation';
const memberNote = (server: string, user: string) => root(server) + '/notes/' + id(user);
export type OverrideEffect = 'allow' | 'deny' | 'inherit';
export interface OverrideState {
  all: string[];
  categoryId?: string | null;
  effective?: string[];
  overrides: Record<string, OverrideEffect>;
  categoryOverrides?: Record<string, OverrideEffect>;
}
export interface BanRow { userId: string; displayName?: string; username?: string; reason?: string; expiresAt?: string; createdAt?: string }
export interface WarningRow { id: string; status: string; target_name?: string; target_display?: string; reason?: string; created_at?: string; expires_at?: string; }
export interface AuditRow { id: string; action: string; target_name?: string; actor_name?: string; created_at?: string; reason?: string; }
export interface RoleAccess { is_owner: boolean; permissions: string[]; all: string[]; descriptions: Record<string, string> }
export interface MemberNote {
  id: string;
  userId: string;
  body: string;
  authorId: string;
  authorName: string;
  createdAt: string;
  updatedAt: string;
}
export interface RoleEdit { name?: string; color?: string | null; permissions?: string[] }

export const CommunityAdminApi = {
  roleAccess: (server: string, signal?: AbortSignal) =>
    request<RoleAccess>('GET', root(server) + '/roles/permissions', { signal }),
  editRole: (server: string, roleId: string, body: RoleEdit) =>
    request('PATCH', role(server, roleId), { body }),
  deleteRole: (server: string, roleId: string) => request('DELETE', role(server, roleId)),
  reorderRoles: (server: string, orderedIds: string[]) =>
    request('POST', root(server) + '/roles/reorder', { body: { orderedIds } }),
  assignRole: (server: string, roleId: string, userId: string, assign: boolean) => assign
    ? request('POST', role(server, roleId) + '/assign', { body: { userId } })
    : request('DELETE', role(server, roleId) + '/assign/' + id(userId)),
  memberNote: (server: string, userId: string, signal?: AbortSignal) =>
    request<{ note: MemberNote | null }>('GET', memberNote(server, userId), { signal, cache: 'no-store' }),
  saveMemberNote: (server: string, userId: string, body: string, signal?: AbortSignal) =>
    request<{ ok: boolean; note: MemberNote }>('PUT', memberNote(server, userId), { body: { body }, signal }),
  deleteMemberNote: (server: string, userId: string, signal?: AbortSignal) =>
    request<{ ok: boolean; removed: boolean }>('DELETE', memberNote(server, userId), { signal }),
  nickname: (server: string, userId: string, nickname: string | null) =>
    request('PATCH', root(server) + '/members/' + id(userId) + '/nickname', { body: { nickname } }),
  action: (server: string, action: 'kick' | 'ban' | 'unban' | 'timeout' | 'warn',
    body: { userId: string; reason?: string; minutes?: number }) =>
    request('POST', action === 'warn' ? moderation(server) + '/warnings' : root(server) + '/' + action, { body }),
  bans: (server: string, signal?: AbortSignal) => request<BanRow[]>('GET', root(server) + '/bans', { signal }),
  warnings: (server: string, signal?: AbortSignal) => request<WarningRow[]>('GET', moderation(server) + '/warnings?active=1', { signal }),
  liftWarning: (server: string, actionId: string, reason: string) =>
    request('POST', moderation(server) + '/warnings/' + id(actionId) + '/lift', { body: { reason } }),
  audit: (server: string, signal?: AbortSignal) => request<AuditRow[]>('GET', moderation(server) + '/audit', { signal }),
  overrides: (server: string, kind: 'channels' | 'categories', target: string, signal?: AbortSignal) =>
    request<OverrideState>('GET', scope(server, kind, target) + '/overrides', { signal }),
  setOverride: (server: string, kind: 'channels' | 'categories', target: string, permission: string, effect: OverrideEffect) =>
    request('PUT', scope(server, kind, target) + '/overrides/' + id(permission), { body: { effect } }),
  reorderChannels: (server: string, orderedIds: string[]) =>
    request('POST', root(server) + '/channels/reorder', { body: { orderedIds } }),
  duplicateChannel: (server: string, target: string) => request('POST', scope(server, 'channels', target) + '/duplicate'),
  deleteResource: (server: string, kind: 'channels' | 'categories', target: string) =>
    request('DELETE', scope(server, kind, target)),
  reorderCategories: (server: string, orderedIds: string[]) =>
    request('POST', root(server) + '/categories/reorder', { body: { orderedIds } }),
};
