// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react';

import { Api } from '../../src/platform/api';
import { DirectMessages } from '../../src/screens/DirectMessages';

const originals = { ...Api };

afterEach(() => {
  cleanup();
  Object.assign(Api, originals);
  window.history.replaceState(null, '', '/');
});

describe('the direct messages screen', () => {
  it('reads the real conversation list and names its people', async () => {
    Api.dms = async () => [
      { id: 'dm-1', peer: { id: 'u2', displayName: 'Lin' }, lastMessage: { authorName: 'Lin', content: 'See you' }, unreadCount: 2 },
      { id: 'g1', isGroup: true, name: 'Weekend plans', memberCount: 3 },
    ];
    Api.dmInvites = async () => [];

    const view = render(<DirectMessages />);
    expect(await view.findByText('Lin')).toBeTruthy();
    expect(view.getByText('Weekend plans')).toBeTruthy();
    expect(view.getByText('Lin: See you')).toBeTruthy();
    expect(view.getByLabelText('2 unread')).toBeTruthy();
  });

  it('accepts a group invitation through the server', async () => {
    const accepted: string[] = [];
    Api.dms = async () => [];
    Api.dmInvites = async () => [{
      id: 'i1', conversationId: 'g1', displayName: 'Weekend plans', memberCount: 3,
      inviter: { id: 'u2', displayName: 'Grace' },
    }];
    Api.acceptDmInvite = async (id) => { accepted.push(id); return { conversation: { id: 'g1' } }; };

    const view = render(<DirectMessages />);
    expect(await view.findByText('Grace invited you · 3 people')).toBeTruthy();
    fireEvent.click(view.getByRole('button', { name: 'Accept' }));
    await waitFor(() => expect(accepted).toEqual(['i1']));
    await waitFor(() => expect(window.location.pathname).toBe('/dms/g1'));
  });
});
