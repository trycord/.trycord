// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, waitFor, within } from '@testing-library/react';

import { GroupSettings } from '../../src/features/dms/GroupSettings';
import { Api, type DmDetail } from '../../src/platform/api';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const group: DmDetail = {
  id: 'group', name: 'Workshop', isGroup: true, myRole: 'owner',
  people: [
    { id: 'owner', displayName: 'Ada', role: 'owner' },
    { id: 'member', displayName: 'Lin', role: 'member' },
    { id: 'third', displayName: 'Kim', role: 'member' },
  ],
  permissions: { canRename: true, canRemoveMembers: true, canTransferOwnership: true, canPromoteMembers: true },
};

describe('group conversation settings', () => {
  it('waits for confirmation and sends the selected group member to the real adapter', async () => {
    const remove = vi.spyOn(Api, 'removeDmGroupMember').mockResolvedValue({});
    const refreshed = { ...group, people: group.people?.filter(person => person.id !== 'member') };
    vi.spyOn(Api, 'dm').mockResolvedValue(refreshed);
    const changed = vi.fn();
    const view = render(<GroupSettings dm={group} viewerId="owner" onChanged={changed} onClose={() => {}} onLeft={() => {}} />);
    const row = view.getAllByRole('listitem').find(item => item.textContent?.includes('Lin'))!;
    fireEvent.click(within(row).getByRole('button', { name: 'Remove' }));
    expect(remove).not.toHaveBeenCalled();
    fireEvent.click(view.getByRole('button', { name: 'Cancel' }));
    expect(remove).not.toHaveBeenCalled();
    const reopened = view.getAllByRole('listitem').find(item => item.textContent?.includes('Lin'))!;
    fireEvent.click(within(reopened).getByRole('button', { name: 'Remove' }));
    fireEvent.click(view.getByRole('button', { name: 'Remove member' }));
    await waitFor(() => expect(changed).toHaveBeenCalledWith(refreshed));
    expect(remove).toHaveBeenCalledExactlyOnceWith('group', 'member');
  });

  it('does not offer actions rejected by the two-member floor or member permissions', () => {
    const dm = { ...group, myRole: 'member', people: group.people?.slice(0, 2), permissions: { canLeave: true } };
    const view = render(<GroupSettings dm={dm} viewerId="member" onChanged={() => {}} onClose={() => {}} onLeft={() => {}} />);
    expect(view.queryByRole('button', { name: 'Leave group' })).toBeNull();
    expect(view.queryByRole('button', { name: 'Make owner' })).toBeNull();
    expect(view.queryByRole('button', { name: 'Save name' })).toBeNull();
    expect(view.getByText('A group needs at least two people.', { exact: false })).toBeTruthy();
  });
});
