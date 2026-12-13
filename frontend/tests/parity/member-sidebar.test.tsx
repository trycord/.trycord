// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react';

import { Api } from '../../src/platform/api';
import { MemberSidebar } from '../../src/features/members/MemberSidebar';

const originals = { ...Api };

afterEach(() => {
  cleanup();
  Object.assign(Api, originals);
});

describe('the member sidebar', () => {
  it('reads the real member page and says presence in words', async () => {
    Api.serverMembers = async () => ({
      items: [
        { id: 'u1', username: 'ada', display_name: 'Ada', presence: 'online', is_owner: true },
        { id: 'u2', username: 'lin', nickname: 'Lin', presence: 'dnd' },
      ],
      total: 2,
      hasMore: false,
    });

    const view = render(<MemberSidebar serverId="s1" channelId="c1" />);
    expect(await view.findByText('Ada')).toBeTruthy();
    expect(view.getByText('2 members')).toBeTruthy();
    expect(view.getByLabelText('Online')).toBeTruthy();
    expect(view.getByLabelText('Do not disturb')).toBeTruthy();
    expect(view.getByText('owner')).toBeTruthy();
  });

  it('narrows on the server rather than in the browser', async () => {
    const asked: Array<string | undefined> = [];
    Api.serverMembers = async (_id, options) => {
      asked.push(options?.q);
      return { items: [], total: 0, hasMore: false };
    };

    const view = render(<MemberSidebar serverId="s1" channelId="c1" />);
    await waitFor(() => expect(asked.length).toBe(1));
    fireEvent.change(view.getByLabelText('Find a member'), { target: { value: 'ada' } });
    await waitFor(() => expect(asked).toContain('ada'));
  });

  it('offers the channel facts on the About tab', async () => {
    Api.serverMembers = async () => ({ items: [], total: 0, hasMore: false });
    Api.channels = async () => ({ channels: [{ id: 'c1', name: 'general', type: 'text', topic: 'The main room.' }] });

    const view = render(<MemberSidebar serverId="s1" channelId="c1" />);
    fireEvent.click(view.getByRole('tab', { name: 'About' }));
    expect(await view.findByText('# general')).toBeTruthy();
    expect(view.getByText('The main room.')).toBeTruthy();
  });
});
