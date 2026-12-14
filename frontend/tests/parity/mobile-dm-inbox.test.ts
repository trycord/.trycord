// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
const f = vi.hoisted(() => ({ user: 'alex', host: 'https://local.test', navigate: vi.fn(), request: vi.fn() }));
vi.mock('../../src/platform/config', () => ({ backendUrl: () => f.host }));
vi.mock('../../src/platform/router', () => ({ navigate: f.navigate }));
vi.mock('../../src/platform/session', () => ({ session: {
  get: () => f.user ? { status: 'signed-in', user: { id: f.user } } : { status: 'signed-out' },
  subscribe: vi.fn(),
} }));
vi.mock('../../src/platform/api', () => ({ request: f.request }));

import { backToDmInbox, dmPreviewTime, matchesInboxConversation, mobileDmInboxQuery, mobileDmInboxPosition, openMobileDm, saveDmPreferences,
  supportsDmPreferences, takeMobileDmReturnTarget, watchMobileDmWidth } from '../../src/features/dms/mobileInbox';

afterEach(() => {
  vi.restoreAllMocks(); f.navigate.mockReset(); f.request.mockReset();
  window.history.replaceState(null, '');
  f.user = ''; mobileDmInboxPosition();
  f.user = 'alex'; f.host = 'https://local.test';
});

it('restores inbox scroll and the opening row only for the current identity and instance', () => {
  openMobileDm('conversation id', 167, '@mara');
  expect(mobileDmInboxQuery()).toBe('@mara');
  expect(f.navigate).toHaveBeenLastCalledWith('/dms/conversation%20id');
  expect(mobileDmInboxPosition()).toBe(167);
  expect(takeMobileDmReturnTarget()).toBe('conversation id');
  expect(takeMobileDmReturnTarget()).toBeNull();
  f.host = 'https://another.test';
  expect(mobileDmInboxQuery()).toBe('');
  expect(mobileDmInboxPosition()).toBe(0);
  expect(takeMobileDmReturnTarget()).toBeNull();
});

it('backs through a marked inbox entry, but not through an external chat deep-link', () => {
  const back = vi.spyOn(window.history, 'back').mockImplementation(() => {});
  backToDmInbox();
  expect(f.navigate).toHaveBeenLastCalledWith('/dms', { replace: true });
  expect(back).not.toHaveBeenCalled();
  openMobileDm('chat', 82);
  backToDmInbox();
  expect(back).toHaveBeenCalledOnce();
  f.user = 'different';
  backToDmInbox();
  expect(back).toHaveBeenCalledOnce();
  expect(f.navigate).toHaveBeenLastCalledWith('/dms', { replace: true });
});

it('uses real summary capabilities and only accepts a confirmed preference change', async () => {
  expect(supportsDmPreferences({ id: 'legacy' })).toBe(false);
  expect(supportsDmPreferences({ id: 'current', pinned: false, muted: false })).toBe(true);
  f.request.mockResolvedValueOnce({ pinned: true, muted: false }).mockResolvedValueOnce({});
  await expect(saveDmPreferences('chat', { pinned: true })).resolves.toEqual({ pinned: true, muted: false });
  expect(f.request).toHaveBeenCalledWith('PATCH', '/api/dms/chat/preferences', { body: { pinned: true } });
  await expect(saveDmPreferences('chat', { muted: true })).rejects.toThrow('confirm');
  expect(dmPreviewTime('not-a-date')).toBeNull();
  expect(dmPreviewTime('2026-12-13T21:00:00Z')?.dateTime).toBe('2026-12-13T21:00:00.000Z');
});

it('tracks and cleans up DM layout changes on both modern and older WebKit media queries', () => {
  for (const legacy of [false, true]) {
    const add = vi.fn();
    const remove = vi.fn();
    const update = vi.fn();
    const media = { matches: false, ...(legacy
      ? { addListener: add, removeListener: remove }
      : { addEventListener: add, removeEventListener: remove }) };
    const cleanup = watchMobileDmWidth(media as unknown as MediaQueryList, update);
    const callback = add.mock.calls[0]?.[legacy ? 0 : 1];
    if (!legacy) expect(add).toHaveBeenCalledWith('change', callback);
    media.matches = true;
    callback();
    expect(update).toHaveBeenCalledWith(true);
    cleanup();
    expect(remove).toHaveBeenCalledWith(...(legacy ? [callback] : ['change', callback]));
  }
});

it('matches only available conversation names and usernames, not message content', () => {
  const dm = { id: 'm', peer: { id: 'a', displayName: 'Mara QA', username: 'testpeer' }, lastMessage: { content: 'Private detail' } };
  expect(matchesInboxConversation(dm, ' MARA @TestPeer ')).toBe(true);
  expect(matchesInboxConversation(dm, 'Private detail')).toBe(false);
  expect(matchesInboxConversation({ id: 'g', isGroup: true, name: 'Saturday Plans' }, 'plans')).toBe(true);
});
