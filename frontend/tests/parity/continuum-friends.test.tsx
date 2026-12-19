// @vitest-environment jsdom
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { Api, ApiError, type ContinuumFriend } from '../../src/platform/api';
import { ContinuumFriends } from '../../src/screens/ContinuumFriends';

const original = { ...Api };
afterEach(() => { cleanup(); Object.assign(Api, original); });

it('keeps older or disabled instances out of the local Friends UI', async () => {
  let checked = false;
  Api.continuumFriendSettings = async () => { checked = true; throw new ApiError('NOT_FOUND', 'old server', 404); };
  const page = render(<ContinuumFriends />);
  await waitFor(() => expect(checked).toBe(true));
  expect(page.queryByRole('region', { name: 'Cross-instance friends' })).toBeNull();
});

it('needs opt-in, sends only an explicit address and can accept and remove', async () => {
  const peer = { instanceId: 'other', userId: 'another-account' };
  const settings = { enabled: true, address: { instanceId: 'home', userId: 'my-account' } };
  const incoming: ContinuumFriend = { id: 'r1', direction: 'incoming', state: 'pending', delivery: 'confirmed', peer };
  const asked: unknown[] = [];
  Api.continuumFriendSettings = async () => ({ enabled: false, address: null });
  Api.setContinuumFriends = async enabled => { expect(enabled).toBe(true); return settings; };
  Api.continuumFriends = async () => [incoming];
  Api.sendContinuumFriend = async address => { asked.push(address); return incoming; };
  Api.actContinuumFriend = async (id, action) => {
    expect(id).toBe(incoming.id);
    return { ...incoming, state: action === 'accept' ? 'accepted' : 'removed' };
  };
  const page = render(<ContinuumFriends />);
  const join = await page.findByRole('button', { name: 'Opt in to cross-instance friends' });
  expect(page.queryByLabelText('Their friend address')).toBeNull();
  fireEvent.click(join);
  expect(await page.findByDisplayValue('home / my-account')).toBeTruthy();
  fireEvent.change(page.getByLabelText('Their friend address'), { target: { value: '  other  /  another-account  ' } });
  fireEvent.click(page.getByRole('button', { name: 'Send cross-instance request' }));
  await page.findByText('The other instance received your request.');
  expect(asked).toEqual([peer]);
  fireEvent.click(page.getByRole('button', { name: 'Accept' }));
  await page.findByText('Friend');
  fireEvent.click(page.getByRole('button', { name: 'Remove' }));
  await page.findByRole('dialog');
  fireEvent.click(page.getByRole('button', { name: 'Remove friend' }));
  await page.findByText('No cross-instance friends or requests.');
  expect(page.queryByRole('button', { name: 'Message' })).toBeNull();
});
