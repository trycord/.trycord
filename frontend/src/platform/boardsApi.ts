import { request } from './api';
import { communityRoute } from './pagesApi';

const id = encodeURIComponent;
const root = (server: string) => '/api/servers/' + id(server) + '/boards';
const boardPath = (server: string, board: string) => root(server) + '/' + id(board);
const cardPath = (server: string, board: string, card: string) => boardPath(server, board) + '/cards/' + id(card);

export function boardsRoute(server: string, board?: string, card?: string) {
  const base = communityRoute(server) + '/workspace';
  return board ? base + '/board/' + id(board) + (card ? '/card/' + id(card) : '') : base + '/boards';
}

export const boardPriorities = { low: 'Low', normal: 'Normal', high: 'High', urgent: 'Urgent' } as const;
export const boardStatuses = {
  open: 'Open', in_progress: 'In progress', blocked: 'Blocked', done: 'Done', cancelled: 'Cancelled',
} as const;
export interface Board {
  id: string; name: string; description: string; spaceId: string | null;
}
export interface BoardColumn { id: string; name: string; position: number }
export interface BoardMilestone {
  id: string; name: string; description: string; dueAt: string | null; dueTimezone: string | null;
}
export interface BoardActivity {
  id: string; actorId: string; field: string | null; from: string | null; to: string | null; createdAt: string;
}
export interface CardInput {
  title: string; body: string; assigneeId: string | null; dueAt: string | null; dueTimezone: string | null;
  priority: keyof typeof boardPriorities; status: keyof typeof boardStatuses; labels: string[];
}
export interface BoardCard extends Omit<CardInput, 'labels'> {
  id: string; columnId: string; position: number; version: number; createdBy: string;
  sourceChannelId: string | null; sourceMessageId: string | null;
}
export type LinkKind = 'channel' | 'document' | 'event';
export interface BoardCardDetail extends BoardCard {
  labels: string[]; activity: BoardActivity[]; milestones: BoardMilestone[];
  links: Array<{ id: string; kind: LinkKind | 'message' | 'discussion'; targetId: string | null }>;
}
export interface BoardDetail extends Board {
  columns: BoardColumn[]; cards: BoardCard[]; milestones: BoardMilestone[];
}

export const BoardsApi = {
  list: (server: string, signal?: AbortSignal) => request<Board[]>('GET', root(server), { signal }),
  create: (server: string, body: { name: string; description: string; spaceId: string | null }) =>
    request<BoardDetail>('POST', root(server), { body }),
  board: (server: string, board: string, signal?: AbortSignal) =>
    request<BoardDetail>('GET', boardPath(server, board), { signal }),
  column: (server: string, board: string, name: string) =>
    request<BoardColumn>('POST', boardPath(server, board) + '/columns', { body: { name } }),
  milestone: (server: string, board: string, body: Omit<BoardMilestone, 'id'>) =>
    request<BoardMilestone>('POST', boardPath(server, board) + '/milestones', { body }),
  card: (server: string, board: string, card: string, signal?: AbortSignal) =>
    request<BoardCardDetail>('GET', cardPath(server, board, card), { signal }),
  createCard: (server: string, board: string, body: CardInput & { columnId: string }) =>
    request<BoardCardDetail>('POST', boardPath(server, board) + '/cards', { body }),
  editCard: (server: string, board: string, card: string, body: CardInput & { version: number }) =>
    request<BoardCardDetail>('PATCH', cardPath(server, board, card), { body }),
  moveCard: (server: string, board: string, card: string, body: { columnId: string; version: number; position: number }) =>
    request<BoardCardDetail>('POST', cardPath(server, board, card) + '/move', { body }),
  link: (server: string, board: string, card: string, body: { kind: LinkKind; targetId: string }) =>
    request<BoardCardDetail>('POST', cardPath(server, board, card) + '/links', { body }),
  attachMilestone: (server: string, board: string, card: string, milestoneId: string) =>
    request<BoardCardDetail>('POST', cardPath(server, board, card) + '/milestones', { body: { milestoneId } }),
};
