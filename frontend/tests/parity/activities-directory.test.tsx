// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { ApiError, request } from '../../src/platform/api';
import { places } from '../../src/platform/places';
import { ActivitiesDirectory } from '../../src/screens/ActivitiesDirectory';

vi.mock('../../src/platform/api', async importOriginal => ({
  ...await importOriginal<typeof import('../../src/platform/api')>(),
  request: vi.fn(),
}));

afterEach(() => {
  cleanup();
  vi.mocked(request).mockReset();
  places.set({ status: 'idle', servers: [], error: null });
});

it.each([true, false])('uses one Relay entry only when a permitted mode is available (%s)', async (permitted) => {
  places.set({ status: 'ready', servers: [{ id: 's1', name: 'Server' }], error: null });
  vi.mocked(request).mockImplementation(async (_method, path) => {
    switch (path) {
      case '/api/voice/activities': return { relayQuickPlay: true, relayPractice: true, relayVersus: true } as never;
      case '/api/servers/s1/channels': return { channels: [{ id: 'v1', name: 'Room', type: 'voice' }] } as never;
      case '/api/voice/channels/v1/relay/entry?mode=versus':
        if (permitted) return { serverId: 's1' } as never;
        break;
    }
    throw new ApiError('FORBIDDEN', 'Access denied', 403);
  });
  render(<ActivitiesDirectory />);
  expect((await screen.findByRole('link', { name: 'Open Quick Play' })).getAttribute('href')).toBe('/home/relay');
  fireEvent.change(screen.getByRole('combobox', { name: 'Community' }), { target: { value: 's1' } });
  fireEvent.change(await screen.findByRole('combobox', { name: 'Voice channel' }), { target: { value: 'v1' } });
  if (permitted) {
    expect((await screen.findByRole('link', { name: 'Open Relay' })).getAttribute('href')).toBe('/server/s1/channel/v1/relay/main');
  } else {
    await screen.findByText('You don’t have access to activities in this voice channel.');
    expect(screen.queryByRole('link', { name: 'Open Relay' })).toBeNull();
  }
  expect(screen.queryByRole('link', { name: /Relay Practice|Relay Versus/ })).toBeNull();
});

it('renders featured and library title plates without requesting artwork', async () => {
  vi.mocked(request).mockResolvedValue({
    relayQuickPlay: true, relayMissions: true, andromedaSolo: true, velocitySolo: true,
    bridgeSolo: true, blackoutSolo: true, sovereignSolo: true, containmentSolo: true,
  } as never);
  const {container} = render(<ActivitiesDirectory />);
  await screen.findByRole('link', {name: 'Play Relay Quick Play'});
  expect(screen.getByRole('link', {name: 'Open Containment'}).getAttribute('href')).toBe('/home/containment');
  expect(container.querySelectorAll('.ef-activity-title-plate')).toHaveLength(9);
  expect(container.querySelector('.ef-activity-library img')).toBeNull();
  expect(screen.queryByText('Illustrated cover')).toBeNull();
});
