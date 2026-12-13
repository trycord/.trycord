// @vitest-environment jsdom
import { act, cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { FederatedRail } from '../../src/features/federation/FederatedNavigation';
import { ContinuumApi, type FederatedPlace } from '../../src/platform/developerApi';
import { forgetFederatedMembership, refreshFederatedPlaces } from '../../src/platform/federatedPlaces';
import { federatedLocation, federatedRoute } from '../../src/platform/federatedRoutes';
import { routeHref, logicalPath } from '../../src/platform/router';
import { session } from '../../src/platform/session';

const joined: FederatedPlace = { id: 'relay', originInstanceId: 'peer-a', originCommunityId: 'remote-1',
  name: 'Ember Test', originName: 'Remote lab', relationship: 'joined', channels: [{id: 'room-1', name:'General', type:'text'}] };
const discovered: FederatedPlace = { ...joined, originCommunityId: 'remote-2', name: 'Not joined', relationship:'discovered' };
const viewer = (id: string) => session.set({ status: 'signed-in', user: { id, username: id, displayName: id }, error: null });

afterEach(() => {
  cleanup(); vi.restoreAllMocks(); session.set({ status:'signed-out', user:null, error:null });
});

it('navigates through a mounted deep link and lists only joined peers in a labeled rail', async () => {
  viewer('account-one');
  vi.spyOn(ContinuumApi, 'communities').mockResolvedValue([joined, discovered]);
  await refreshFederatedPlaces();
  const link = federatedRoute(joined, 'room-1');
  expect(federatedLocation(logicalPath(routeHref(link, '/app', true), '/app'))).toEqual({ instance: 'peer-a', community: 'remote-1', channel: 'room-1' });
  expect(federatedLocation(link + '/unknown')).toBeNull();
  render(<FederatedRail pathname={link} />);
  const group = screen.getByRole('group', {name:'Federated servers'});
  const icon = within(group).getByRole('link',{name:'Ember Test · Remote lab'});
  expect(icon.getAttribute('aria-current')).toBe('location');
  expect(within(group).queryByRole('link',{name:/Not joined/})).toBeNull();
});

it('clears joined entries on leave and never allows an old request to repopulate another account', async () => {
  viewer('account-one');
  const get = vi.spyOn(ContinuumApi, 'communities').mockResolvedValueOnce([joined]);
  await refreshFederatedPlaces();
  render(<FederatedRail pathname="/home" />);
  expect(screen.getByRole('group', {name:'Federated servers'})).toBeTruthy();
  await act(async () => forgetFederatedMembership(joined));
  expect(screen.queryByRole('group', {name:'Federated servers'})).toBeNull();
  let finish!: (rows: FederatedPlace[]) => void;
  get.mockImplementationOnce(() => new Promise(resolve => {finish = resolve;})).mockResolvedValueOnce([discovered]);
  await act(async () => {
    const stale = refreshFederatedPlaces(true);
    viewer('account-two');
    await refreshFederatedPlaces();
    finish([joined]);
    await stale;
  });
  expect(screen.queryByRole('group', {name:'Federated servers'})).toBeNull();
});
