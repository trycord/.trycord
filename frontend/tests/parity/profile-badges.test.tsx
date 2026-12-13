// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { ProfileBadges, ProfileBadgeEditor } from '../../src/features/profiles/ProfileBadges';
import { PagesApi, type ProfileRow } from '../../src/platform/pagesApi';

afterEach(() => {cleanup(); vi.restoreAllMocks();});

it('selects and clears optional badges through the real profile client contract', async () => {
  const profile = { id: 'user', username: 'test', displayName: 'Test' } as ProfileRow;
  const update = vi.spyOn(PagesApi, 'updateProfile')
    .mockResolvedValueOnce({ ...profile, profileBadges: ['builder', 'artist', 'music'] })
    .mockResolvedValueOnce({ ...profile, profileBadges: [] });
  render(<ProfileBadgeEditor initial={['builder']} />);
  expect((screen.getByRole('checkbox', {name: 'Builder'}) as HTMLInputElement).checked).toBe(true);
  fireEvent.click(screen.getByRole('checkbox', {name: 'Artist'}));
  fireEvent.click(screen.getByRole('checkbox', {name: 'Music'}));
  expect((screen.getByRole('checkbox', {name: 'Gaming'}) as HTMLInputElement).disabled).toBe(true);
  fireEvent.click(screen.getByRole('button', {name: 'Save badges'}));
  expect(await screen.findByText('Profile badges saved.')).toBeTruthy();
  expect(update).toHaveBeenNthCalledWith(1, {profileBadges: ['builder', 'artist', 'music']});
  fireEvent.click(screen.getByRole('button', {name: 'Clear badges'}));
  fireEvent.click(screen.getByRole('button', {name: 'Save badges'}));
  expect(await screen.findByText('Profile badges saved.')).toBeTruthy();
  expect(update).toHaveBeenNthCalledWith(2, {profileBadges: []});
});

it('renders labels as accessible interest chips and ignores spoofed or duplicate IDs', () => {
  render(<ProfileBadges values={['builder', 'verified', 'builder', 'music', 'admin']} label="Global interest badges" />);
  const list = screen.getByRole('list', {name: 'Global interest badges'});
  expect(within(list).getAllByRole('listitem')).toHaveLength(2);
  expect(within(list).getByText('Builder')).toBeTruthy();
  expect(within(list).getByText('Music')).toBeTruthy();
  expect(screen.queryByText('verified')).toBeNull();
});
