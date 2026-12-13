// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { EarnedProfileBadges, ProfileTags, ProfileTagEditor } from '../../src/features/profiles/ProfileBadges';
import { PagesApi, type ProfileRow } from '../../src/platform/pagesApi';

afterEach(() => {cleanup(); vi.restoreAllMocks();});

it('selects and clears optional tags through the real profile client contract', async () => {
  const profile = { id: 'user', username: 'test', displayName: 'Test' } as ProfileRow;
  const update = vi.spyOn(PagesApi, 'updateProfile')
    .mockResolvedValueOnce({ ...profile, profileTags: ['builder', 'artist', 'music'] })
    .mockResolvedValueOnce({ ...profile, profileTags: [] });
  render(<ProfileTagEditor initial={['builder']} />);
  expect((screen.getByRole('checkbox', {name: 'Builder'}) as HTMLInputElement).checked).toBe(true);
  fireEvent.click(screen.getByRole('checkbox', {name: 'Artist'}));
  fireEvent.click(screen.getByRole('checkbox', {name: 'Music'}));
  expect((screen.getByRole('checkbox', {name: 'Gaming'}) as HTMLInputElement).disabled).toBe(true);
  fireEvent.click(screen.getByRole('button', {name: 'Save tags'}));
  expect(await screen.findByText('Interest tags saved.')).toBeTruthy();
  expect(update).toHaveBeenNthCalledWith(1, {profileTags: ['builder', 'artist', 'music']});
  fireEvent.click(screen.getByRole('button', {name: 'Clear tags'}));
  fireEvent.click(screen.getByRole('button', {name: 'Save tags'}));
  expect(await screen.findByText('Interest tags saved.')).toBeTruthy();
  expect(update).toHaveBeenNthCalledWith(2, {profileTags: []});
});

it('renders labels as accessible interest chips and ignores spoofed or duplicate IDs', () => {
  render(<ProfileTags values={['builder', 'verified', 'builder', 'music', 'admin']} label="Global interest tags" />);
  const list = screen.getByRole('list', {name: 'Global interest tags'});
  expect(within(list).getAllByRole('listitem')).toHaveLength(2);
  expect(within(list).getByText('Builder')).toBeTruthy();
  expect(within(list).getByText('Music')).toBeTruthy();
  expect(screen.queryByText('verified')).toBeNull();
});

it('renders earned milestones separately and ignores self-selected or spoofed IDs', () => {
  render(<><ProfileTags values={['one-year', 'builder']} /><EarnedProfileBadges values={['builder', 'one-year', 'one-year', 'staff']} /></>);
  const tags = screen.getByRole('list', {name: 'Interest tags'});
  expect(within(tags).getAllByRole('listitem')).toHaveLength(1);
  expect(within(tags).getByText('Builder')).toBeTruthy();
  const awards = screen.getByRole('list', {name: 'Earned badges'});
  expect(within(awards).getAllByRole('listitem')).toHaveLength(1);
  expect(within(awards).getByText('One year on this instance')).toBeTruthy();
  expect(within(awards).queryByRole('checkbox')).toBeNull();
});

it('edits saved interests on an older instance without treating them as earned badges', async () => {
  const update = vi.spyOn(PagesApi, 'updateProfile').mockResolvedValue({
    id: 'legacy', username: 'legacy', displayName: 'Legacy', profileBadges: ['music'],
  });
  render(<ProfileTagEditor legacy initial={['music', 'artist']} />);
  fireEvent.click(screen.getByRole('checkbox', {name: 'Artist'}));
  fireEvent.click(screen.getByRole('button', {name: 'Save tags'}));
  expect(await screen.findByText('Interest tags saved.')).toBeTruthy();
  expect(update).toHaveBeenCalledWith({profileBadges: ['music']});
  expect(screen.queryByRole('list', {name: 'Earned badges'})).toBeNull();
});
