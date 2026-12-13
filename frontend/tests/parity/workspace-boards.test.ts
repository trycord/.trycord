import { afterEach, describe, expect, it, vi } from 'vitest';
import { BoardsApi, boardsRoute } from '../../src/platform/boardsApi';
import { request } from '../../src/platform/api';
import { boardDue } from '../../src/screens/WorkspaceBoards';

vi.mock('../../src/platform/api', () => ({ request: vi.fn() }));
afterEach(() => vi.clearAllMocks());

describe('workspace boards contract', () => {
  it('uses the legacy-compatible route shapes and encodes each identifier', () => {
    expect(boardsRoute('server one')).toBe('/server/server%20one/workspace/boards');
    expect(boardsRoute('server', 'a/b')).toBe('/server/server/workspace/board/a%2Fb');
    expect(boardsRoute('server', 'board', 'q?x')).toBe('/server/server/workspace/board/board/card/q%3Fx');
  });
  it('sends a version and explicit destination when moving a card', async () => {
    await BoardsApi.moveCard('server', 'board', 'card', { columnId: 'target', version: 3, position: 11 });
    expect(request).toHaveBeenCalledWith('POST', '/api/servers/server/boards/board/cards/card/move',
      { body: { columnId: 'target', version: 3, position: 11 } });
  });
  it('sends creation payloads to their actual scope', async () => {
    await BoardsApi.create('server', { name: 'Sprint', description: '', spaceId: null });
    await BoardsApi.column('server', 'board', 'Review');
    await BoardsApi.attachMilestone('server', 'board', 'card', 'milestone');
    expect(request).toHaveBeenNthCalledWith(1, 'POST', '/api/servers/server/boards',
      { body: { name: 'Sprint', description: '', spaceId: null } });
    expect(request).toHaveBeenNthCalledWith(2, 'POST', '/api/servers/server/boards/board/columns', { body: { name: 'Review' } });
    expect(request).toHaveBeenNthCalledWith(3, 'POST', '/api/servers/server/boards/board/cards/card/milestones',
      { body: { milestoneId: 'milestone' } });
  });
  it('round-trips an unchanged due date and zone, and supports clearing dates', () => {
    const local = '2030-03-16T12:15';
    const original = { dueAt: new Date(local).toISOString(), dueTimezone: 'Europe/Bucharest' };
    expect(boardDue(local, original)).toEqual(original);
    expect(boardDue('', original)).toEqual({ dueAt: null, dueTimezone: null });
    expect(() => boardDue('no')).toThrow('valid date');
  });
});
