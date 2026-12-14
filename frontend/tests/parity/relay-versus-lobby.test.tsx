// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react';

const request = vi.hoisted(() => vi.fn());
vi.mock('../../src/platform/api', () => ({ request }));
import RelayVersusLobby from '../../src/features/activities/RelayVersusLobby';

const url = '/api/voice/channels/voice-1/relay';
const owner = { id: 'alice', name: 'Alice', team: 'ember' as const };
const peer = { id: 'bob', name: 'Bob', team: 'frost' as const };
const lobby = { id: 'fixture', hostId: 'alice', teamSize: 1, locked: false, players: [owner] };
afterEach(() => { cleanup(); request.mockReset(); });

it('creates only on request, and only lets the host lock full teams', async () => {
  request.mockResolvedValueOnce({ maxTeamSize: 4, viewerId: 'alice', lobby: null });
  request.mockResolvedValueOnce({ maxTeamSize: 4, viewerId: 'alice', lobby });
  request.mockResolvedValueOnce({ maxTeamSize: 4, viewerId: 'alice', lobby: { ...lobby, players: [owner, peer] } });
  request.mockResolvedValueOnce({ maxTeamSize: 4, viewerId: 'alice', lobby: { ...lobby, players: [owner, peer], locked: true } });
  const view = render(<RelayVersusLobby channelId="voice-1" onClose={vi.fn()} />);
  const create = await view.findByRole('button', { name: 'Create lobby' });
  expect(request.mock.calls.map(call => call[0])).toEqual(['GET']);
  expect(view.getByText(/more modes are coming soon/)).toBeTruthy();
  fireEvent.click(create);
  const lock = await view.findByRole('button', { name: 'Lock teams' }) as HTMLButtonElement;
  expect(lock.disabled).toBe(true);
  expect(request).toHaveBeenLastCalledWith('POST', url, expect.objectContaining({ body: { action: 'create', teamSize: 1, mapId: 'ember-yard' } }));
  fireEvent.click(view.getByRole('button', { name: 'Refresh lobby' }));
  await waitFor(() => expect(lock.disabled).toBe(false));
  fireEvent.click(lock);
  await view.findByRole('button', { name: 'Unlock teams' });
  expect(request).toHaveBeenLastCalledWith('POST', url, expect.objectContaining({ body: { action: 'lock', lobbyId: 'fixture' } }));
  expect(view.queryByRole('button', { name: 'Play' })).toBeNull();
});

it('does not rejoin automatically or expose host controls to other participants', async () => {
  request.mockResolvedValueOnce({ maxTeamSize: 4, viewerId: 'bob', lobby });
  request.mockResolvedValueOnce({ maxTeamSize: 4, viewerId: 'bob', lobby: { ...lobby, players: [owner, peer] } });
  request.mockResolvedValueOnce({ maxTeamSize: 4, viewerId: 'bob', lobby });
  const view = render(<RelayVersusLobby channelId="voice-1" onClose={vi.fn()} />);
  const join = await view.findByRole('button', { name: 'Join lobby' });
  expect(request.mock.calls.map(call => call[0])).toEqual(['GET']);
  fireEvent.click(join);
  const leave = await view.findByRole('button', { name: 'Leave lobby' });
  expect(view.queryByRole('button', { name: 'Lock teams' })).toBeNull();
  expect(view.queryByRole('combobox', { name: 'Players per team' })).toBeNull();
  fireEvent.click(leave);
  await view.findByRole('button', { name: 'Join lobby' });
  expect(request).toHaveBeenLastCalledWith('POST', url, expect.objectContaining({ body: { action: 'leave', lobbyId: 'fixture' } }));
});
