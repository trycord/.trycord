// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Discover, PlacesDirectory, ServiceStatus } from '../../src/screens/PageDirectory';
import { Api } from '../../src/platform/api';
import { webBuild, webBuildIdentity } from '../../src/platform/buildIdentity';
import { PagesApi, type DiscoveryRow } from '../../src/platform/pagesApi';
import { incidentsApi } from '../../src/platform/incidentsApi';
import { places } from '../../src/platform/places';

afterEach(() => {
  cleanup(); vi.restoreAllMocks(); places.set({ status: 'idle', servers: [], error: null });
});

const listing: DiscoveryRow = { id: 'public-a', name: 'Audio group', description: 'Visible rehearsal listing', member_count: 7 };

describe('Discover, Places and Service status', () => {
  it('only offers sign-in for a guest and asks the opted-in directory for explicit searches', async () => {
    const discover = vi.spyOn(PagesApi, 'discover').mockResolvedValue({ items: [listing], total: 1, pages: 1 });
    const join = vi.spyOn(PagesApi, 'joinPublic');
    render(<Discover signedIn={false} />);
    const scope = screen.getByRole('region', { name: 'Public communities on this instance' });
    expect(within(scope).getByRole('status').textContent).toContain('Reading the public directory');
    expect(await within(scope).findByRole('link', { name: 'Sign in to join Audio group' })).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Explore federated communities' })).toBeNull();
    expect(screen.queryByText(/0 channels/)).toBeNull();
    fireEvent.change(screen.getByLabelText('Find a community'), { target: { value: ' mix ' } });
    expect(discover).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));
    expect(await screen.findByText(/matching “mix” on this instance/)).toBeTruthy();
    expect(discover).toHaveBeenLastCalledWith('mix', 1, expect.any(AbortSignal));
    expect(join).not.toHaveBeenCalled();
  });

  it('does not navigate on a rejected public join and shows the reason on its own row', async () => {
    vi.spyOn(PagesApi, 'discover').mockResolvedValue({ items: [listing], total: 1, pages: 1 });
    const join = vi.spyOn(PagesApi, 'joinPublic').mockRejectedValue(new Error('This community now requires an invitation.'));
    render(<Discover signedIn />);
    fireEvent.click(await screen.findByRole('button', { name: 'Join Audio group' }));
    const scope = screen.getByRole('region', { name: 'Public communities on this instance' });
    expect((await within(scope).findByRole('alert')).textContent).toContain('requires an invitation');
    expect(join).toHaveBeenCalledWith(listing.id);
    expect(screen.queryByRole('link', { name: 'Open Audio group' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Explore federated communities' }).getAttribute('href')).toBe('/federation');
  });

  it('filters only the communities present in the authenticated membership store', () => {
    places.set({ status: 'ready', servers: [listing, { id: 'b', name: 'Other group' }], error: null });
    render(<PlacesDirectory />);
    expect(screen.getByRole('link', { name: 'Open Audio group' })).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Filter your communities'), { target: { value: 'other' } });
    expect(screen.queryByRole('link', { name: 'Open Audio group' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Open Other group' })).toBeTruthy();
    act(() => places.set({ status: 'ready', servers: [], error: null }));
    expect(screen.getByText('You haven’t joined any communities yet.')).toBeTruthy();
  });

  it('uses the real health wire shape, separates failed metadata and retries live checks', async () => {
    vi.spyOn(incidentsApi, 'status').mockResolvedValue({ incidents: [], maintenance: [], openIncidents: 0, summary: 'No incidents' });
    vi.spyOn(Api, 'instance').mockRejectedValue(new Error('Metadata unavailable'));
    const health = vi.spyOn(Api, 'health').mockResolvedValueOnce({ ok: true, db: 'ok', version: 'test-build' } as never)
      .mockRejectedValue(new Error('Unreachable'));
    render(<ServiceStatus />);
    expect(await screen.findByText('Responding')).toBeTruthy();
    expect(screen.getByText('Reachable')).toBeTruthy();
    const build = screen.getByLabelText('Web app build');
    expect(within(build).getByText(webBuild.code)).toBeTruthy();
    expect(within(build).getByText(webBuild.version)).toBeTruthy();
    expect(screen.getByText('Connected server version')).toBeTruthy();
    expect(screen.getByText('test-build')).toBeTruthy();
    expect(await screen.findByText('Instance details could not be loaded.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Check again' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Unreachable');
    expect(screen.queryByText('Responding')).toBeNull();
    expect(within(build).getByText(webBuild.version)).toBeTruthy();
    expect(health).toHaveBeenCalledTimes(2);
  });
  it('derives the product code from the release rather than storing another version', () => {
    expect(webBuildIdentity('1.0.0-rc8')).toEqual({ code: 'TC-WEB-RC08', version: '1.0.0-rc8' });
    expect(webBuildIdentity('1.0.1')).toEqual({ code: 'TC-WEB-1.0.1', version: '1.0.1' });
  });
});
