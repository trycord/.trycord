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
  it('keeps names single-line and uses the highest colored role plus privacy-aware presence', async () => {
    Api.serverMembers = async () => ({
      items: [
        { id: 'u1', username: 'ada', nickname: 'ada', display_name: 'Ada', is_owner: true },
        { id: 'u2', username: 'lin', nickname: 'Lin', roles: [
          { name: 'No color' }, { name: 'Steward', color: '#b67cee' }, { name: 'Helper', color: '#fb9022' },
        ] },
        { id: 'u3', username: 'rui', display_name: 'Rui', presence: 'online' },
      ],
      total: 3,
      hasMore: false,
    });
    Api.memberPresence = async () => ({ u1: 'online', u2: 'dnd', u3: null });

    const view = render(<MemberSidebar serverId="s1" channelId="c1" />);
    expect(await view.findByRole('img', { name: 'Online', exact: true })).toBeTruthy();
    expect(view.getByRole('img', { name: 'Do not disturb' })).toBeTruthy();
    expect(view.getByTitle('Community owner')).toBeTruthy();
    expect(view.getByText('Ada')).toBeTruthy();
    expect(view.getByText('Lin').style.color).toBe('rgb(182, 124, 238)');
    expect(view.queryByText('Steward')).toBeNull();
    expect(view.queryByText('@lin')).toBeNull();
    expect(view.getByRole('region', { name: 'Other members' }).textContent).toContain('Rui');
    expect(view.getByRole('button', { name: 'View member Rui' }).querySelector('.tb-presence')).toBeNull();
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
