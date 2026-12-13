import { request } from './api';

export interface CommunityEmoji {
  id: string;
  name: string;
  serverId: string;
  url: string;
}
const path = (server: string) => '/api/servers/' + encodeURIComponent(server);

function imageForm(file: File, name?: string) {
  const body = new FormData();
  body.append('file', file);
  if (name) body.append('name', name);
  return body;
}

export const communityMediaApi = {
  emojis: (server: string, signal?: AbortSignal) => request<CommunityEmoji[]>('GET', path(server) + '/emojis', { signal }),
  uploadEmoji: (server: string, name: string, file: File) =>
    request<CommunityEmoji>('POST', path(server) + '/emojis', { body: imageForm(file, name) }),
  removeEmoji: (server: string, emoji: string) => request('DELETE', path(server) + '/emojis/' + encodeURIComponent(emoji)),
  uploadBrand: (server: string, kind: 'icon' | 'banner', file: File) =>
    request<{ url: string }>('POST', path(server) + '/' + kind, { body: imageForm(file) }),
  removeBrand: (server: string, kind: 'icon' | 'banner') => request('DELETE', path(server) + '/' + kind),
};
