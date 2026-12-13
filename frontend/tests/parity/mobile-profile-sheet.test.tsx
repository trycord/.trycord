// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, within } from '@testing-library/react';

import { CommunityMemberProfile } from '../../src/features/members/CommunityMemberProfile';
import { CommunityProfilesApi } from '../../src/platform/communityProfiles';

const member = { id: 'member', joined_at: '2025-03-10T00:00:00Z',
  roles: [{ id: 'role', name: 'Designer', color: '#f06c34' }, { id: 'unsafe', name: 'Guest', color: 'var(--not-a-role-color)' }] };
const profile = { userId: 'member', serverId: 'server', username: 'example',
  nickname: 'Scoped name', bio: '<b>Scoped biography</b>', global: null };

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it('renders the scoped biography, real join date and validated roles without exposing global profile controls', async () => {
  vi.spyOn(CommunityProfilesApi, 'read').mockResolvedValue(profile);
  const close = vi.fn();
  const view = render(<CommunityMemberProfile serverId="server" member={member} viewerId="another-member" onClose={close} />);
  const dialog = within(view.getByRole('dialog', { name: 'Community profile' }));
  expect((await dialog.findByText('<b>Scoped biography</b>')).querySelector('b')).toBeNull();
  expect(dialog.getByRole('region', { name: 'Community membership' }).querySelector('time')?.dateTime).toBe(member.joined_at);
  expect(dialog.getByText('Designer').style.getPropertyValue('--tc-profile-role-color')).toBe('#f06c34');
  expect(dialog.getByText('Guest').style.getPropertyValue('--tc-profile-role-color')).toBe('');
  expect(dialog.queryByRole('link', { name: 'View global profile' })).toBeNull();
  expect(dialog.queryByRole('link', { name: 'Edit global profile' })).toBeNull();
  expect(dialog.queryByRole('button', { name: 'Edit community profile' })).toBeNull();
  fireEvent.keyDown(document, { key: 'Escape' });
  expect(close).toHaveBeenCalledOnce();
});

it('keeps global editing separate from saving a community bio', async () => {
  vi.spyOn(CommunityProfilesApi, 'read').mockResolvedValue(profile);
  const save = vi.spyOn(CommunityProfilesApi, 'save').mockResolvedValue({ ...profile, bio: 'Scoped change' });
  const view = render(<CommunityMemberProfile serverId="server" member={member} viewerId="member" onClose={vi.fn()} />);
  const edit = await view.findByRole('button', { name: 'Edit community profile' });
  expect(view.getByRole('link', { name: 'Edit global profile' }).getAttribute('href')).toBe('/settings/profile');
  fireEvent.click(edit);
  fireEvent.change(view.getByLabelText('Community bio'), { target: { value: 'Scoped change' } });
  fireEvent.click(view.getByRole('button', { name: 'Save community profile' }));
  expect(await view.findByText('Community profile saved.')).toBeTruthy();
  expect(save).toHaveBeenCalledExactlyOnceWith('server', 'member', { nickname: 'Scoped name', bio: 'Scoped change' });
});
