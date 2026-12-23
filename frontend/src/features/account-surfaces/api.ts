import { request } from '../../platform/api';

export type AnnouncementLevel = 'info' | 'warning' | 'critical';

export interface AnnouncementDraft {
  body: string;
  level: AnnouncementLevel;
  linkLabel: string | null;
  linkHref: string | null;
  expiresAt: string | null;
  showOnHomepage?: boolean;
}

export interface Announcement extends AnnouncementDraft {
  id: string;
  active: boolean;
  createdAt: string;
  updatedAt: string | null;
}

export type CollectionVisibility = 'private' | 'community';

export interface CollectionDraft {
  name: string;
  visibility: CollectionVisibility;
}

export interface Collection extends CollectionDraft {
  id: string;
  ownerId: string;
  serverId: string;
  serverName: string;
  itemCount?: number;
}

export interface CollectionItem {
  id: string;
  itemId: string;
  itemType: 'message' | 'file' | 'link';
  itemRef: string | null;
  title: string | null;
  createdAt: string;
}

export interface CollectionDetail extends Collection {
  items: CollectionItem[];
}

const announcement = '/api/announcements';
const collection = '/api/personal/collections';
const byId = (base: string, id: string) => base + '/' + encodeURIComponent(id);

export const AnnouncementApi = {
  live: (signal?: AbortSignal) => request<Announcement[]>('GET', announcement, { signal }),
  capabilities: (signal?: AbortSignal) => request<{ showOnHomepage: boolean }>('GET', announcement + '/capabilities', { signal }),
  all: (signal?: AbortSignal) => request<Announcement[]>('GET', announcement + '/all', { signal }),
  create: (body: AnnouncementDraft) => request<Announcement>('POST', announcement, { body }),
  update: (id: string, body: Partial<AnnouncementDraft> & { active?: boolean }) =>
    request<Announcement>('PATCH', byId(announcement, id), { body }),
  remove: (id: string) => request<{ ok: boolean }>('DELETE', byId(announcement, id)),
};

export const CollectionApi = {
  list: (signal?: AbortSignal) => request<Collection[]>('GET', collection, { signal }),
  get: (id: string, signal?: AbortSignal) => request<CollectionDetail>('GET', byId(collection, id), { signal }),
  create: (body: CollectionDraft & { serverId: string }) => request<Collection>('POST', collection, { body }),
  update: (id: string, body: CollectionDraft) => request<Collection>('PATCH', byId(collection, id), { body }),
  remove: (id: string) => request<{ ok: boolean }>('DELETE', byId(collection, id)),
  addLink: (id: string, itemRef: string, title: string | null) =>
    request<CollectionItem>('POST', byId(collection, id) + '/items', { body: { itemType: 'link', itemRef, title } }),
  removeItem: (id: string, itemId: string) => request<{ ok: boolean }>('DELETE', byId(collection, id) + '/items/' + encodeURIComponent(itemId)),
};

/** The server takes relative links here; defend the browser URL parser as well. */
export function safeInstancePath(value: string | null | undefined): string | null {
  if (!value || !value.startsWith('/') || value.startsWith('//') || /[\\\u0000-\u0020\u007f]/.test(value)) return null;
  try {
    const base = 'https://trycord.invalid';
    const resolved = new URL(value, base);
    return resolved.origin === base ? value : null;
  } catch { return null; }
}

export function safeSavedLink(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return (url.protocol === 'https:' || url.protocol === 'http:') && !url.username && !url.password ? url.href : null;
  } catch { return null; }
}
