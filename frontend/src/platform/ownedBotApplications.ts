import { request } from './api';
import type { BotInstallation } from './botInstallManagementApi';

export type OwnedBotApplication = {
  id: string;
  name: string;
  description: string | null;
  scopes: string[];
  createdAt: string;
  installCode: string;
  installEnabled: boolean;
};

const root = '/api/bot-applications';
const app = (id: string) => root + '/' + encodeURIComponent(id);

export const OwnedBotApplicationsApi = {
  list: (signal: AbortSignal) =>
    request<{ applications: OwnedBotApplication[] }>('GET', root, { signal }),
  create: (body: { name: string; description?: string }) =>
    request<{ application: OwnedBotApplication; token: string }>('POST', root, { body }),
  detail: (id: string, signal: AbortSignal) =>
    request<{ application: OwnedBotApplication; installations: BotInstallation[] }>('GET', app(id), { signal }),
  rotate: (id: string) =>
    request<{ application: OwnedBotApplication; token: string }>('POST', app(id) + '/rotate'),
  setInstallEnabled: (id: string, installEnabled: boolean) =>
    request<{ application: OwnedBotApplication }>('PATCH', app(id), { body: { installEnabled } }),
  uninstall: (id: string) =>
    request<{ ok: boolean }>('DELETE', root + '/installations/' + encodeURIComponent(id)),
};
