// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Home } from '../../src/screens/Home';
import { Api } from '../../src/platform/api';
import { places } from '../../src/platform/places';

vi.mock('../../src/features/account-surfaces/Announcements', () => ({ LiveAnnouncements: () => null }));

beforeEach(() => {
  places.set({ status: 'idle', servers: [], error: null });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it('gives a new account useful actions and does not pretend it has joined a community', async () => {
  vi.spyOn(Api, 'servers').mockResolvedValue([]);
  render(<Home user={{ id: 'guest', username: 'kai', displayName: 'kai' }} />);
  expect(screen.getByRole('heading', { name: 'Welcome, kai' })).toBeTruthy();
  const doors = screen.getByRole('navigation', { name: 'Get around Trycord' });
  expect(within(doors).getByRole('link', { name: /Direct messages/ }).getAttribute('href')).toBe('/dms');
  expect(within(doors).getByRole('link', { name: /Find communities/ }).getAttribute('href')).toBe('/discover');
  expect(within(doors).getAllByRole('link')).toHaveLength(2);
  expect(screen.queryByRole('link', { name: /activities|quick play/i })).toBeNull();
  expect((await screen.findByRole('link', { name: 'Create a community' })).getAttribute('href')).toBe('/servers/new');
});

it('makes joined communities clickable without refetching the shared rail data or exposing IDs as names', async () => {
  const calls = vi.spyOn(Api, 'servers');
  places.set({
    status: 'ready', error: null,
    servers: [{ id: 'shiny-id', name: 'Studio', member_count: 1 }],
  });
  render(<Home user={null} />);
  expect(screen.getByRole('link', { name: /My communities/ }).getAttribute('href')).toBe('/communities');
  const studio = screen.getByRole('link', { name: 'Studio' });
  expect(studio.getAttribute('href')).toBe('/server/shiny-id');
  expect(document.getElementById(studio.getAttribute('aria-describedby') || '')?.textContent?.trim()).toBe('1 member');
  expect(screen.queryByText('shiny-id')).toBeNull();
  expect(calls).not.toHaveBeenCalled();
});

it('retries a failed read instead of showing an empty-state message', async () => {
  const call = vi.spyOn(Api, 'servers').mockRejectedValueOnce(new Error('Could not load communities.')).mockResolvedValueOnce([]);
  render(<Home user={null} />);
  const retry = await screen.findByRole('button', { name: 'Retry communities' });
  expect(screen.queryByText(/haven’t joined/)).toBeNull();
  fireEvent.click(retry);
  expect(await screen.findByText(/haven’t joined/)).toBeTruthy();
  expect(call).toHaveBeenCalledTimes(2);
});
