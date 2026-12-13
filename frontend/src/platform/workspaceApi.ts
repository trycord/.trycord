import { request } from './api';
import { communityRoute } from './pagesApi';

const id = encodeURIComponent;
const api = (server: string) => '/api/servers/' + id(server);
export type WorkspaceArea = 'files' | 'boards' | 'spaces' | 'documents' | 'events' | 'polls';
export const workspaceSections: ReadonlyArray<{ id: WorkspaceArea; singular: string; label: string; description: string; icon: string }> = [
  { id: 'files', singular: 'file', label: 'Files', description: 'Upload, find and download community files.', icon: 'file' },
  { id: 'boards', singular: 'board', label: 'Boards', description: 'Track shared work.', icon: 'layers' },
  { id: 'spaces', singular: 'space', label: 'Spaces', description: 'Organized channels, pages and links.', icon: 'layers' },
  { id: 'documents', singular: 'document', label: 'Documents', description: 'Community notes, shared revisions and comments.', icon: 'file' },
  { id: 'events', singular: 'event', label: 'Events', description: 'See what is scheduled and tell organizers if you can join.', icon: 'calendar' },
  { id: 'polls', singular: 'poll', label: 'Polls', description: 'Ask a question, cast a ballot or read the results.', icon: 'chart' },
];
export function workspaceRoute(server: string, area?: WorkspaceArea, item?: string) {
  const root = communityRoute(server) + '/workspace';
  if (!area) return root;
  if (!item) return root + '/' + area;
  return root + '/' + workspaceSections.find((section) => section.id === area)?.singular + '/' + id(item);
}
export type SpaceItemKind = 'channel' | 'document' | 'board' | 'resource';
export interface SpaceItemInput { kind: SpaceItemKind; targetId?: string; title?: string; url?: string }
export interface SpaceInput { name: string; description: string; isPrivate: boolean; requiredRoleId: string | null }
export interface SpaceItem { id: string; kind: string; targetId?: string | null; title?: string; url?: string | null }
export interface Space { id: string; name: string; description?: string; isPrivate?: boolean; requiredRoleId?: string | null; items: SpaceItem[] }
export interface DocBlock {
  type: string;
  text?: string;
  level?: number;
  kind?: string;
  ordered?: boolean;
  items?: string[];
  href?: string;
  src?: string;
  alt?: string;
  attribution?: string;
  language?: string;
  caption?: string;
  headers?: string[];
  rows?: string[][];
}
export interface Doc { id: string; title: string; body: DocBlock[]; revision: number; spaceId?: string | null; updatedAt?: string }
export interface DocRevision { id: string; title: string; body: DocBlock[]; revision: number; createdAt?: string }
export interface DocComparison {
  from: { revision: number; title: string };
  to: { revision: number; title: string };
  titleChanged: boolean;
  changes: { index: number; change: 'added' | 'removed' | 'changed'; before: DocBlock | null; after: DocBlock | null }[];
}
export interface DocComment { id: string; authorId: string; body: string; createdAt?: string; resolvedAt?: string | null }
export interface EventInput {
  title: string;
  description: string;
  startsAt: string;
  endsAt: string;
  timezone: string;
  locationUrl: string | null;
  capacity: number | null;
  attendanceVisibility: 'members' | 'organisers';
}
export interface WorkspaceEvent extends EventInput {
  id: string;
  spaceId?: string | null;
  startsAtLocal?: string;
  endsAtLocal?: string;
  voiceChannelId?: string | null;
}
export type Rsvp = 'going' | 'maybe' | 'declined';
export interface Attendance {
  counts: Record<Rsvp, number>;
  attendees: Array<{ userId: string; username: string; displayName: string; status: Rsvp }>;
  attendanceVisibility: EventInput['attendanceVisibility'];
  capacity?: number | null;
}
export interface Poll {
  id: string;
  question: string;
  scoring: 'plurality' | 'ranked';
  status: string;
  createdBy: string;
  isAnonymous: boolean;
  allowsMultiple: boolean;
  maxChoices: number;
  eligibility: 'members' | 'role';
  requiredRoleId?: string | null;
  opensAt?: string | null;
  closesAt?: string | null;
  hasAnswers?: boolean;
  quorum?: number | null;
}
export interface PollDetail extends Poll { options: Array<{ id: string; label: string }> }
export interface PollInput {
  question: string; options: string[]; scoring: Poll['scoring']; isAnonymous: boolean; allowsMultiple: boolean; maxChoices?: number;
  eligibility?: Poll['eligibility']; requiredRoleId?: string | null; quorum?: number | null; opensAt?: string | null; closesAt?: string | null;
}
export interface PollTally {
    options: Array<{ id: string; label: string; score: number; votes: number }>;
    ballots: number;
    winner: string | null;
    tied?: string[];
}
export interface PollResults {
  closed: boolean;
  results: PollTally | null;
  recount?: PollTally | null;
}
const getter = <T>(server: string, path: string, signal?: AbortSignal) =>
  request<T>('GET', api(server) + path, { signal });
const mutation = <T>(method: 'POST' | 'PUT' | 'PATCH', server: string, path: string, body?: unknown) =>
  request<T>(method, api(server) + path, { body });
const doc = (document: string) => '/documents/' + id(document);
const event = (value: string) => '/events/' + id(value);
const poll = (value: string) => '/polls/' + id(value);

export const WorkspaceApi = {
  spaces: (server: string, signal?: AbortSignal) => getter<Space[]>(server, '/spaces', signal),
  space: (server: string, spaceId: string, signal?: AbortSignal) => getter<Space>(server, '/spaces/' + id(spaceId), signal),
  createSpace: (server: string, name: string, description: string) => mutation<Space>('POST', server, '/spaces', { name, description }),
  saveSpace: (server: string, spaceId: string | null, input: SpaceInput) =>
    mutation<Space>(spaceId ? 'PATCH' : 'POST', server, spaceId ? '/spaces/' + id(spaceId) : '/spaces', input),
  deleteSpace: (server: string, spaceId: string) =>
    request('DELETE', api(server) + '/spaces/' + id(spaceId)),
  addSpaceItem: (server: string, spaceId: string, input: SpaceItemInput) =>
    mutation<SpaceItem>('POST', server, '/spaces/' + id(spaceId) + '/items', input),
  deleteSpaceItem: (server: string, spaceId: string, itemId: string) =>
    request('DELETE', api(server) + '/spaces/' + id(spaceId) + '/items/' + id(itemId)),
  orderSpaceItems: (server: string, spaceId: string, orderedIds: string[]) =>
    mutation<SpaceItem[]>('POST', server, '/spaces/' + id(spaceId) + '/reorder', { orderedIds }),
  documents: (server: string, q: string, offset: number, signal?: AbortSignal) => getter<Doc[]>(server, q
    ? '/documents/search?' + new URLSearchParams({ q, limit: '30' }) : '/documents?' + new URLSearchParams({
      limit: '30', offset: String(offset),
    }), signal),
  document: (server: string, document: string, signal?: AbortSignal) => getter<Doc>(server, doc(document), signal),
  createDocument: (server: string, title: string, body: DocBlock[]) =>
    mutation<Doc>('POST', server, '/documents', { title, body }),
  updateDocument: (server: string, document: string, title: string, body: DocBlock[], revision: number) =>
    mutation<Doc>('PUT', server, doc(document), { title, body, revision }),
  revisions: (server: string, document: string, signal?: AbortSignal) =>
    getter<DocRevision[]>(server, doc(document) + '/revisions?limit=30', signal),
  compareRevisions: (server: string, document: string, from: number, to: number, signal?: AbortSignal) =>
    getter<DocComparison>(server, doc(document) + '/compare?' + new URLSearchParams({ from: String(from), to: String(to) }), signal),
  comments: (server: string, document: string, signal?: AbortSignal) =>
    getter<DocComment[]>(server, doc(document) + '/comments', signal),
  addComment: (server: string, document: string, body: string) =>
    mutation<DocComment>('POST', server, doc(document) + '/comments', { body }),
  resolveComment: (server: string, document: string, comment: string, resolved: boolean) =>
    mutation<DocComment>('POST', server, doc(document) + '/comments/' + id(comment) + '/resolve', { resolved }),
  events: (server: string, signal?: AbortSignal) => getter<WorkspaceEvent[]>(server, '/events', signal),
  event: (server: string, value: string, signal?: AbortSignal) => getter<WorkspaceEvent>(server, event(value), signal),
  saveEvent: (server: string, value: string | null, input: EventInput) =>
    mutation<WorkspaceEvent>(value ? 'PATCH' : 'POST', server, value ? event(value) : '/events', input),
  attendance: (server: string, value: string, signal?: AbortSignal) =>
    getter<Attendance>(server, event(value) + '/attendance', signal),
  rsvp: (server: string, value: string, status: Rsvp) =>
    mutation<{ status: Rsvp }>('POST', server, event(value) + '/rsvp', { status }),
  polls: (server: string, signal?: AbortSignal) => getter<Poll[]>(server, '/polls', signal),
  poll: (server: string, value: string, signal?: AbortSignal) => getter<PollDetail>(server, poll(value), signal),
  savePoll: (server: string, value: string | null, input: PollInput) =>
    mutation<PollDetail>(value ? 'PATCH' : 'POST', server, value ? poll(value) : '/polls', input),
  vote: (server: string, value: string, choices: string[]) =>
    mutation<PollDetail>('POST', server, poll(value) + '/vote', { choices }),
  results: (server: string, value: string, signal?: AbortSignal, recount = false) =>
    getter<PollResults>(server, poll(value) + '/results' + (recount ? '?recount=1' : ''), signal),
  close: (server: string, value: string) => mutation<PollResults>('POST', server, poll(value) + '/close'),
};

export function visibleInWorkspace<T extends { spaceId?: string | null }>(resource: T, spaces: readonly Space[]) {
  return !resource.spaceId || spaces.some((space) => space.id === resource.spaceId);
}

export function safeWorkspaceLink(raw?: string | null): string | null {
  if (!raw || /[\u0000-\u0020\u007f\\]/.test(raw)) return null;
  if (raw.startsWith('/') && !raw.startsWith('//')) return raw;
  try {
    const link = new URL(raw);
    return ((link.protocol === 'https:' || link.protocol === 'http:') && !link.username && !link.password)
      || link.protocol === 'mailto:' ? link.href : null;
  } catch { return null; }
}
