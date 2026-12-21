import { request } from './api';

export type InstallGrant = { name: string; description: string };
export type BotInstallInvite = { id: string; scopes: string[]; createdAt: string; expiresAt: string; revokedAt: string | null; targetServerId?: string };
export type BotInstallation = {
  id: string; applicationId: string; applicationName?: string; childApplicationId: string; serverId: string; serverName: string;
  scopes: string[]; installedAt: string; revokedAt: string | null;
};

const root = '/api/bot-installs';
const app = (appId: string) => root + '/applications/' + encodeURIComponent(appId);

export const BotInstallManagementApi = {
  invites: (appId: string, signal: AbortSignal) =>
    request<{ invites: BotInstallInvite[]; scopes: InstallGrant[] }>('GET', app(appId) + '/invites', { signal }),
  createInvite: (appId: string, body: { scopes: string[]; expiresInHours: number; targetServerId?: string }) =>
    request<{ invite: BotInstallInvite; code: string }>('POST', app(appId) + '/invites', { body }),
  revokeInvite: (appId: string, inviteId: string) =>
    request<{ ok: boolean }>('DELETE', app(appId) + '/invites/' + encodeURIComponent(inviteId)),
  installations: (appId: string, signal: AbortSignal) =>
    request<{ installations: BotInstallation[] }>('GET', app(appId) + '/installations', { signal }),
  community: (serverId: string, signal: AbortSignal) =>
    request<{ installations: BotInstallation[] }>('GET', root + '/communities/' + encodeURIComponent(serverId), { signal }),
  rotate: (appId: string, installationId: string) =>
    request<{ installation: BotInstallation; token: string }>('POST', app(appId) + '/installations/' + encodeURIComponent(installationId) + '/rotate'),
  uninstall: (installationId: string) =>
    request<{ ok: boolean }>('DELETE', root + '/installations/' + encodeURIComponent(installationId)),
};
