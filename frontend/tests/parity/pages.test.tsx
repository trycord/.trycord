// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

const calls = vi.hoisted(() => ({ discover: vi.fn(), search: vi.fn(), notifications: vi.fn(), markRead: vi.fn() }));
vi.mock('../../src/platform/legacy', () => ({
  createIcon: () => document.createElementNS('http://www.w3.org/2000/svg', 'svg'),
  syncLegacyAccount: vi.fn(),
}));
vi.mock('../../src/platform/pagesApi', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../src/platform/pagesApi')>();
  return { ...real, PagesApi: { ...real.PagesApi, ...calls } };
});

import { Discover, Inbox, Search, visibleSearchRows } from '../../src/screens/PageDirectory';
import { communityRoute, notificationRoute } from '../../src/platform/pagesApi';

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

describe('page navigation addresses', () => {
  it('encodes server and channel identifiers as path segments', () => {
    expect(communityRoute('demo/../one', 'a?b')).toBe('/server/demo%2F..%2Fone/channel/a%3Fb');
  });

  it('only shows a space-linked document when membership for its own community is confirmed', () => {
    const rows = [
      { id: 'public', kind: 'document', server_id: 'a', space_id: null },
      { id: 'allowed', kind: 'document', server_id: 'a', space_id: 'shared' },
      { id: 'missing', kind: 'document', server_id: 'b', space_id: 'shared' },
      { id: 'otherwise', kind: 'message', server_id: 'a' },
    ];
    const visible = new Map([['a', [{ id: 'shared', name: 'Visible', items: [] }]]]);
    expect(visibleSearchRows(rows, visible).map((entry) => entry.id)).toEqual(['public', 'allowed', 'otherwise']);
  });

  it('uses only recognized notification contexts, not server-supplied arbitrary URLs', () => {
    expect(notificationRoute({ id: 'm', type: 'reply', context: { serverId: 's', channelId: 'c' } })).toBe('/server/s/channel/c');
    expect(notificationRoute({ id: 'm', type: 'reply', context: { conversationId: 'd' } })).toBe('/dms/d');
    expect(notificationRoute({ id: 'm', type: 'community_invite', referenceId: 'qa-123' })).toBe('/invite/qa-123');
    expect(notificationRoute({ id: 'm', type: 'unknown', referenceId: 'https://example.test' })).toBeNull();
  });
});

describe('ported page states', () => {
  it('draws discovery failures honestly and retries the same scope', async () => {
    calls.discover.mockRejectedValueOnce(new Error('Discovery is off')).mockResolvedValueOnce({ items: [], pages: 1, total: 0 });
    render(<Discover signedIn={false} />);
    expect((await screen.findByRole('alert')).textContent).toContain('Discovery is off');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('No public communities match that search.')).toBeTruthy();
    expect(calls.discover).toHaveBeenLastCalledWith('', 1, expect.any(AbortSignal));
  });

  it('sends an explicit search and points results toward the containing channel', async () => {
    calls.search.mockResolvedValue([{ id: 'msg', server_id: 's', channel_id: 'c', channel_name: 'general',
      content: 'Archived checklist' }]);
    render(<Search />);
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));
    expect(screen.getByRole('alert').textContent).toContain('at least two characters');
    expect(calls.search).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText('Search text'), { target: { value: 'Archived' } });
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));
    expect(await screen.findByText('Archived checklist')).toBeTruthy();
    expect(screen.getByRole('link', { name: '#general' }).getAttribute('href')).toBe('/server/s/channel/c');
    expect(calls.search).toHaveBeenCalledWith('Archived', '', expect.any(AbortSignal));
  });

  it('links global document hits to the verified workspace detail route', async () => {
    calls.search.mockResolvedValue([{ id: 'doc-1', kind: 'document', server_id: 's1', server_name: 'Room',
      title: 'Release notes', space_id: null }]);
    render(<Search />);
    fireEvent.change(screen.getByLabelText('Search text'), { target: { value: 'Release notes' } });
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));
    expect((await screen.findByRole('link', { name: 'Release notes' })).getAttribute('href')).toBe('/server/s1/workspace/document/doc-1');
  });

  it('filters mentions on the server and links to the original message', async () => {
    calls.notifications.mockResolvedValue({ items: [{
      id: 'notice-1', type: 'mention', detail: 'Mentioned you',
      context: { serverId: 's1', channelId: 'c1', messageId: 'msg-1' },
    }], unreadCount: 9, unreadByCategory: { mention: 1 } });
    render(<Inbox />);
    fireEvent.click(screen.getByRole('button', { name: 'Mentions & replies' }));
    expect((await screen.findByRole('link', { name: 'Open message' })).getAttribute('href'))
      .toBe('/server/s1/channel/c1?message=msg-1');
    expect(calls.notifications).toHaveBeenLastCalledWith(expect.any(AbortSignal), '', 'mention');
    expect(screen.queryByRole('button', { name: 'Mark all read' })).toBeNull();
  });

  it('marks a notification read only after the actual route succeeds', async () => {
    calls.notifications.mockResolvedValue({ items: [{ id: 'notification', type: 'reply', detail: 'A new reply' }], unreadCount: 1 });
    calls.markRead.mockRejectedValueOnce(new Error('Network failed')).mockResolvedValueOnce({ read: true });
    render(<Inbox />);
    await screen.findByText('A new reply');
    fireEvent.click(screen.getByRole('button', { name: 'Mark read' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Network failed');
    fireEvent.click(screen.getByRole('button', { name: 'Mark read' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Mark read' })).toBeNull());
    expect(calls.markRead).toHaveBeenLastCalledWith('notification');
  });
  it('links search validation to the field, then retries a submitted query after a failure', async () => {
    calls.search.mockRejectedValueOnce(new Error('Search is unavailable')).mockResolvedValueOnce([]);
    render(<Search />);
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));
    const field = screen.getByRole('searchbox', { name: 'Search text' });
    expect(field.getAttribute('aria-invalid')).toBe('true');
    expect(document.activeElement).toBe(field);
    fireEvent.change(field, { target: { value: 'trail' } });
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));
    await screen.findByText('Search is unavailable');
    fireEvent.change(field, { target: { value: 'unsent draft' } });
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('No matches. Try different words or another community.')).toBeTruthy();
    expect(calls.search).toHaveBeenLastCalledWith('trail', '', expect.any(AbortSignal));
  });

  it('keeps inbox failure distinct from an empty server result and retries', async () => {
    calls.notifications.mockRejectedValueOnce(new Error('Inbox unavailable')).mockResolvedValueOnce({ items: [], unreadCount: 0 });
    render(<Inbox />);
    await screen.findByText('Inbox unavailable');
    expect(screen.queryByText('No notifications yet.')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('No notifications yet.')).toBeTruthy();
  });

});
