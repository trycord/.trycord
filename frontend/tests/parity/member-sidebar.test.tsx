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
    expect(await view.findByRole('img', { name: 'Online' })).toBeTruthy();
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

  it('opens the next real server page without carrying old rows or presence', async () => {
    Api.serverMembers = async (_id, options) => options?.offset ?
      { items: [{ id: 'later', username: 'Later' }], total: 51, hasMore: false } :
      { items: [{ id: 'first', username: 'First' }], total: 51, hasMore: true };
    Api.memberPresence = async (ids): Promise<Record<string, string | null>> => ids.includes('first') ? { first: 'online' } : {};
    const view = render(<MemberSidebar serverId="s1" channelId="c1" />);
    expect(await view.findByRole('img', { name: 'Online' })).toBeTruthy();
    fireEvent.click(view.getByRole('button', { name: 'Next' }));
    expect(view.queryByText('First')).toBeNull();
    expect(await view.findByText('Later')).toBeTruthy();
    expect(view.queryByRole('img', { name: 'Online' })).toBeNull();
    expect(view.getByRole('button', { name: 'Next' }).hasAttribute('disabled')).toBe(true);
    fireEvent.click(view.getByRole('button', { name: 'Previous' }));
    expect(await view.findByText('First')).toBeTruthy();
  });

  it('clears community-specific search and rows when opening a different community', async () => {
    Api.serverMembers = async (id, options) => ({
      items: [{ id, username: id === 's1' ? 'Old community' : options?.q || 'New community' }],
      total: 1, hasMore: false,
    });
    Api.memberPresence = async () => ({});
    const view = render(<MemberSidebar serverId="s1" channelId="c1" />);
    expect(await view.findByText('Old community')).toBeTruthy();
    fireEvent.change(view.getByLabelText('Find a member'), { target: { value: 'old search' } });
    view.rerender(<MemberSidebar serverId="s2" channelId="c2" />);
    expect((view.getByLabelText('Find a member') as HTMLInputElement).value).toBe('');
    expect(view.queryByText('Old community')).toBeNull();
    expect(await view.findByText('New community')).toBeTruthy();
  });

  it('offers the channel facts on the About tab', async () => {
    Api.serverMembers = async () => ({ items: [], total: 0, hasMore: false });
    Api.channels = async () => ({ channels: [{ id: 'c1', name: 'general', type: 'text', topic: 'The main room.' }] });

    const view = render(<MemberSidebar serverId="s1" channelId="c1" />);
    const members = view.getByRole('tab', { name: 'Members' });
    members.focus();
    fireEvent.keyDown(members, { key: 'ArrowRight' });
    const about = view.getByRole('tab', { name: 'About', selected: true });
    expect(document.activeElement).toBe(about);
    expect(view.getByRole('tabpanel', { name: 'About' }).id).toBe(about.getAttribute('aria-controls'));
    expect(await view.findByText('# general')).toBeTruthy();
    expect(view.getByText('The main room.')).toBeTruthy();
  });
});
