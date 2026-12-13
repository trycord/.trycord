// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react';

import { Api } from '../../src/platform/api';
import { Friends } from '../../src/screens/Friends';

const originals = { ...Api };

afterEach(() => {
  cleanup();
  Object.assign(Api, originals);
  window.history.replaceState(null, '', '/');
});

describe('the friends screen', () => {
  it('lists friends and opens the real conversation', async () => {
    Api.friends = async () => [{ id: 'u1', username: 'lin', displayName: 'Lin' }];
    Api.friendRequests = async () => ({ incoming: [], outgoing: [] });
    Api.createDm = async () => ({ id: 'dm-9' });

    const view = render(<Friends />);
    expect(await view.findByText('Lin')).toBeTruthy();
    fireEvent.click(view.getByRole('button', { name: 'Message' }));

    await waitFor(() => expect(window.location.pathname).toBe('/dms/dm-9'));
  });

  it('accepts a waiting request', async () => {
    const accepted: string[] = [];
    Api.friends = async () => [];
    Api.friendRequests = async () => ({
      incoming: [{ id: 'r1', from: { id: 'u2', username: 'grace', displayName: 'Grace' } }],
      outgoing: [],
    });
    Api.acceptFriendRequest = async (id) => { accepted.push(id); return {}; };

    const view = render(<Friends />);
    fireEvent.click(await view.findByRole('tab', { name: /Pending/ }));
    fireEvent.click(await view.findByRole('button', { name: 'Accept' }));

    await waitFor(() => expect(accepted).toEqual(['r1']));
  });

  it('searches people by name and sends a request through the server', async () => {
    const asked: string[] = [];
    Api.friends = async () => [];
    Api.friendRequests = async () => ({ incoming: [], outgoing: [] });
    Api.searchUsers = async (query) => [{ id: 'u3', username: query, displayName: 'Edsger' }];
    Api.sendFriendRequest = async (id) => { asked.push(id); return { status: 'pending' }; };

    const view = render(<Friends />);
    fireEvent.click(view.getByRole('tab', { name: 'Add friend' }));
    fireEvent.change(view.getByLabelText('Search people by username'), { target: { value: 'edsger' } });
    fireEvent.click(view.getByRole('button', { name: 'Search' }));
    expect(await view.findByText('Edsger')).toBeTruthy();
    fireEvent.click(view.getByRole('button', { name: 'Add friend' }));

    await waitFor(() => expect(asked).toEqual(['u3']));
    await waitFor(() => expect(view.getByText('Request sent to Edsger.')).toBeTruthy());
  });
  it('moves through real tabs by keyboard and distinguishes failures from empty results', async () => {
    Api.friends = async () => { throw new Error('Try again later'); };
    Api.friendRequests = async () => ({ incoming: [], outgoing: [] });
    const view = render(<Friends />);
    await view.findByRole('alert');
    expect(view.queryByText('Reading your friends…')).toBeNull();
    const all = view.getByRole('tab', { name: 'All friends' });
    all.focus();
    fireEvent.keyDown(all, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(view.getByRole('tab', { name: 'Pending' }));
    expect(view.getByRole('tabpanel', { name: 'Pending' })).toBeTruthy();
    expect(view.queryByText('No incoming or outgoing requests.')).toBeNull();
    Api.friends = async () => [];
    fireEvent.click(view.getByRole('button', { name: 'Retry friends and requests' }));
    expect(await view.findByText('No incoming or outgoing requests.')).toBeTruthy();
  });

});
