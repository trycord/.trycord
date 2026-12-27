import { request } from './api';

export type PlatformIdentity = { userId: string; username?: string; displayName?: string; role: string; roleLabel: string; permissions: string[]; capabilities?: { serviceCredentials?: boolean } };
export type AccountAction =
  | { actionType: 'WARNING'; reason: string }
  | { actionType: 'SUSPENSION'; reason: string; expiresInHours: number }
  | { actionType: 'ACCOUNT_BAN'; reason: string; confirm: true };
export type AdminRecord = { id: string; [key: string]: unknown };
export type AdminSection = 'overview' | 'users' | 'communities' | 'reports' | 'cases' | 'appeals' | 'audit'
  | 'approvals' | 'gdpr' | 'federation' | 'roles' | 'settings' | 'system-monitor' | 'observatory' | 'database' | 'mail' | 'voice' | 'incidents' | 'pages' | 'announcements';
export type ListSection = Extract<AdminSection, 'users' | 'communities' | 'reports' | 'cases' | 'appeals' | 'audit' | 'gdpr'>;
export type DetailSection = Extract<ListSection, 'users' | 'communities' | 'reports' | 'cases' | 'appeals'>;
type ListFilters = { q?: string; state?: string; status?: string; action?: string; offset?: number; limit: number };
export type Setting = {
  key: string; label: string; description?: string; type: string; value?: unknown; set?: boolean;
  activitySwitch?: 'global' | 'activity' | 'mode';
  activityGroup?: { id: string; name: string };
  activityAvailability?: { active: number; total: number; reasons: string[] };
  locked?: boolean; consequential?: boolean; canonical?: string; canonicalLabel?: string; source?: string;
  writesOnSave?: string; pendingRestart?: boolean; restartRequired?: boolean;
  env?: string | null; seededFrom?: string | null; lockedReason?: string | null; canonicalRoute?: string | null;
  min?: number | null; max?: number | null; allowed?: string[] | null; showIf?: { key: string; value: unknown } | null;
};
export type ConfigStatus = { pendingRestart?: string[]; lastSavedAt?: string };
export type ConfigCategory = { id: string; label: string; settings: Setting[] };
export type AdminSettings = { categories: ConfigCategory[]; status: ConfigStatus; envAuthority?: { enabled: boolean }; deploymentOnly?: string[] };
export type SettingValue = boolean | number | string | string[];
type AppliedSettings = Pick<AdminSettings, 'categories' | 'status'> & { changed?: string[] };
type Database = { source?: string; dialect?: string; runtime?: { connected?: boolean; openedAt?: string; failures?: number }; saved?: { present?: boolean; savedAt?: string; problem?: string }; pendingRestart?: boolean; credentialRotation?: { allowed: boolean; reason?: string } };
type Backups = { backups: Array<{ name: string; bytes?: number; size?: number; createdAt?: string; modifiedAt?: string; writtenAt?: string }> };
type Mail = { current: string; status: { ready: boolean; problems?: string[] }; validation?: { ok: boolean; problems?: string[] } };
type Overview = Record<'users' | 'servers' | 'enforcedUsers' | 'openReports' | 'openCases' | 'openAppeals' | 'activeRestrictions', number> & { recentAudit?: AdminRecord[] };
export type PlatformAssignment = { userId: string; username?: string; displayName?: string; role: string; roleLabel: string };
type Roles = { roles: { name: string; label: string; description: string; permissions: string[] }[]; admins: PlatformAssignment[] };
type AuditVerification = { valid: boolean; checked: number; legacy: number; brokenAt?: string | null; reason?: string | null };

const root = '/api/admin';
const listPaths: Record<ListSection, string> = {
  users: '/users', communities: '/servers', reports: '/reports', cases: '/cases', appeals: '/appeals', audit: '/audit', gdpr: '/gdpr/requests',
};

export function allowed(identity: PlatformIdentity, permission: string) {
  return identity.permissions.includes('*') || identity.permissions.includes(permission);
}

export function adminRoute(section?: AdminSection, item?: string): string {
  return '/admin' + (section && section !== 'overview' ? '/' + section + (item ? '/' + encodeURIComponent(item) : '') : '');
}

export const platformAdminApi = {
  identity: (signal?: AbortSignal) => request<PlatformIdentity>('GET', root + '/me', { signal }),
  overview: (signal?: AbortSignal) => request<Overview>('GET', root + '/overview', { signal }),
  list: (section: ListSection, filters: ListFilters, signal?: AbortSignal) => {
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries(filters)) if (v !== undefined && String(v) !== '') params.set(k, String(v));
    return request<AdminRecord[]>('GET', root + listPaths[section] + '?' + params, { signal });
  },
  detail: (section: DetailSection, id: string, signal?: AbortSignal) =>
    request<AdminRecord>('GET', root + listPaths[section] + '/' + encodeURIComponent(id), { signal }),
  setCaseStatus: (section: 'reports' | 'cases' | 'appeals', id: string, status: string, note?: string) =>
    request('PATCH', root + listPaths[section] + '/' + encodeURIComponent(id), { body: { status, ...(note ? { note } : {}) } }),
  decideAppeal: (id: string, decision: 'APPROVED' | 'DENIED', note: string) =>
    request('PATCH', root + '/appeals/' + encodeURIComponent(id), { body: { decision, note } }),
  enforceUser: (id: string, action: AccountAction) =>
    request('POST', root + '/users/' + encodeURIComponent(id) + '/enforce', { body: action }),
  liftUser: (id: string, reason: string) =>
    request('POST', root + '/users/' + encodeURIComponent(id) + '/lift', { body: { reason } }),
  liftRestriction: (id: string, restriction: string, reason: string) =>
    request('POST', root + '/users/' + encodeURIComponent(id) + '/restrictions/' + encodeURIComponent(restriction) + '/lift', { body: { reason } }),
  addEvidence: (section: 'reports' | 'cases', id: string, content: string) =>
    request('POST', root + listPaths[section] + '/' + encodeURIComponent(id) + '/evidence', { body: { kind: 'NOTE', content } }),
  approveAccount: (id: string) =>
    request('POST', root + '/users/' + encodeURIComponent(id) + '/approve'),
  addNote: (section: 'reports' | 'cases' | 'appeals' | 'users', id: string, body: string) =>
    request('POST', root + listPaths[section] + '/' + encodeURIComponent(id) + '/notes', { body: { body } }),
  verifyAudit: () => request<AuditVerification>('GET', root + '/audit/verify'),
  approvals: (signal?: AbortSignal) => request<{ enabled: boolean; pending: AdminRecord[]; connectionReview?: 'active' | 'invalid' | 'off' }>('GET', root + '/approvals', { signal }),
  roles: (signal?: AbortSignal) => request<Roles>('GET', root + '/roles', { signal }),
  assignRole: (userId: string, role: string) =>
    request<PlatformAssignment>('POST', root + '/roles', { body: { userId, role } }),
  removeRole: (userId: string) => request('DELETE', root + '/roles/' + encodeURIComponent(userId)),
  runtimeResources: (signal?: AbortSignal, live = false) => request<unknown>('GET', root + '/diagnostics/resources' + (live ? '?live=1' : ''), { signal, cache: 'no-store', timeoutMs: 8000 }),
  settings: (signal?: AbortSignal) => request<AdminSettings>('GET', root + '/settings', { signal }),
  configurationStatus: (signal?: AbortSignal) => request<ConfigStatus>('GET', root + '/settings/status', { signal }),
  saveSetting: (key: string, value: SettingValue, confirmed = false) =>
    request<AppliedSettings>('PUT', root + '/settings', { body: { [key]: value, ...(confirmed ? { __confirm: true } : {}) } }),
  saveSettings: (entries: Record<string, SettingValue>, confirmed = false) =>
    request<AppliedSettings>('PUT', root + '/settings', { body: { ...entries, ...(confirmed ? { __confirm: true } : {}) } }),
  resetSetting: (key: string) => request<AppliedSettings>('DELETE', root + '/settings/' + encodeURIComponent(key)),
  saveIdentity: (key: 'instance.name' | 'instance.description', value: string) =>
    request<{ changed: string[]; status: ConfigStatus }>('PUT', root + '/settings', { body: { [key]: value } }),
  database: (signal?: AbortSignal) => request<Database>('GET', root + '/database', { signal }),
  stageDatabasePassword: (password: string) => request<Database>('PUT', root + '/database/credential',
    { body: { password, __confirm: true } }),
  backups: (signal?: AbortSignal) => request<Backups>('GET', root + '/database/backups', { signal }),
  mail: (signal?: AbortSignal) => request<Mail>('GET', root + '/mail', { signal }),
  voice: (signal?: AbortSignal) => request<{ settings: Setting[]; status: ConfigStatus }>('GET', root + '/voice/settings', { signal }),
};
