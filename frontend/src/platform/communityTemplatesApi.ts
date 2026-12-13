import { request } from './api';
import { backendUrl } from './config';

export interface TemplateLayout {
  categories: { name: string }[];
  channels: { name: string; type: 'text' | 'voice' | 'stage' | 'forum'; category: number | null }[];
}
export interface TemplateDocument {
  format: 'trycord-community-template';
  version: 1;
  title: string;
  summary: string;
  layout: TemplateLayout;
}
export interface TemplateImportPreview { document: TemplateDocument; fingerprint: string }
export interface PublicTemplateLabels { categories: string[]; channels: string[] }
export interface ListedTemplate { id: string; publishedAt: string; document: TemplateDocument }
const market = '/api/community-templates';
const owner = (server: string) => '/api/servers/' + encodeURIComponent(server) + '/template';
export const communityTemplatesApi = {
  list: (q: string, page: number, signal?: AbortSignal) =>
    request<{ page: number; items: ListedTemplate[]; hasMore: boolean }>('GET',
      market + '?' + new URLSearchParams({ q, page: String(page) }), { auth: false, signal }),
  downloadUrl: (id: string) => backendUrl() + market + '/' + encodeURIComponent(id) + '/download',
  use: (id: string, name: string) => request<{ serverId: string }>('POST', market + '/' + encodeURIComponent(id) + '/use', { body: { name } }),
  previewImport: (raw: string) => request<TemplateImportPreview>('POST', market + '/import/preview', { body: { raw } }),
  importFile: (body: { raw: string; fingerprint: string; name: string }) =>
    request<{ serverId: string }>('POST', market + '/import', { body }),
  manage: (server: string, signal?: AbortSignal) => request<{
    layout: TemplateLayout; fingerprint: string; publicSource: boolean; marketEnabled: boolean;
    listing: { id: string; active: boolean; document: TemplateDocument } | null;
  }>('GET', owner(server), { signal }),
  publish: (server: string, body: { title: string; summary: string; fingerprint: string; labels: PublicTemplateLabels }) =>
    request<{ id: string }>('PUT', owner(server), { body }),
  unpublish: (server: string) => request('DELETE', owner(server)),
};
