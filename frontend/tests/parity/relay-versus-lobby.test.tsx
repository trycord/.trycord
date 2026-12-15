// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, waitFor, within } from '@testing-library/react';

const request = vi.hoisted(() => vi.fn());
vi.mock('../../src/platform/api', () => ({ request }));
import RelayVersusLobby from '../../src/features/activities/RelayVersusLobby';
import { defaultRelayMap } from '../../src/features/activities/relayMaps';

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
  expect(view.getByText('Waiting for players')).toBeTruthy();
  expect(within(view.getByRole('list', { name: 'Ember roster' })).getByText('Host')).toBeTruthy();
  expect(within(view.getByRole('list', { name: 'Frost roster' })).getByText('Open seat')).toBeTruthy();
  const arena = view.getByRole('region', {name:'Arena preparation'});
  expect(arena.querySelectorAll('svg rect')).toHaveLength(defaultRelayMap.walls.length + 1);
  const wall = defaultRelayMap.walls[0];
  expect(arena.querySelector('svg rect[x="' + wall?.x + '"][y="' + wall?.y + '"]')).toBeTruthy();
  expect(request).toHaveBeenLastCalledWith('POST', url, expect.objectContaining({ body: { action: 'create', teamSize: 1, mapId: 'ember-yard', terrainVersion: 1 } }));
  fireEvent.click(view.getByRole('button', { name: 'Refresh lobby' }));
  await waitFor(() => expect(lock.disabled).toBe(false));
  expect(view.getByText('Ready to lock')).toBeTruthy();
  fireEvent.click(lock);
  await view.findByRole('button', { name: 'Unlock teams' });
  expect(view.getByText('Teams locked')).toBeTruthy();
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

it('offers terrain capability only when starting and reads the server arena indicator', async () => {
  const locked = { ...lobby, locked: true, elevated: true, mapId: 'signal-ring', players: [owner, peer] };
  request.mockResolvedValue({maxTeamSize: 4, viewerId: 'alice', lobby: locked});
  const view = render(<RelayVersusLobby channelId="voice-1" onClose={vi.fn()} />);
  expect(await view.findByText('Elevated terrain enabled')).toBeTruthy();
  expect(request.mock.calls[0]?.[0]).toBe('GET');
  fireEvent.click(view.getByRole('button', {name:'Start match'}));
  expect(request).toHaveBeenLastCalledWith('POST', url, expect.objectContaining({
    body: {action:'start', lobbyId:'fixture', terrainVersion:1},
  }));
});

it('only offers Meridian on instances that support the shared map catalogue', async () => {
  const viewState = { maxTeamSize: 5, viewerId: 'alice', lobby: null };
  request.mockResolvedValueOnce(viewState);
  request.mockResolvedValueOnce({...viewState,mapIds:['ember-yard','switchback','signal-ring','meridian-array']});
  request.mockResolvedValue({...viewState,mapIds:['ember-yard','switchback','signal-ring','meridian-array']});
  const view = render(<RelayVersusLobby channelId="voice-1" onClose={vi.fn()} />);
  const mapPicker = await view.findByRole('combobox', { name: 'Map' });
  expect(within(mapPicker).queryByRole('option', {name:'Meridian Array'})).toBeNull();
  fireEvent.click(view.getByRole('button', { name: 'Refresh lobby' }));
  expect(await within(mapPicker).findByRole('option', {name:'Meridian Array'})).toBeTruthy();
  fireEvent.change(mapPicker,{target:{value:'meridian-array'}});
  fireEvent.click(view.getByRole('button', { name: 'Create lobby' }));
  expect(request).toHaveBeenLastCalledWith('POST',url,expect.objectContaining({
    body:{action:'create',teamSize:1,mapId:'meridian-array',terrainVersion:1},
  }));
});

it('offers labeled training seats only when the instance enables bot fill and the viewer is host',async()=>{
  const base={maxTeamSize:5,viewerId:'alice',allowBots:true,lobby:{...lobby,teamSize:2}};
  request.mockResolvedValueOnce(base);
  request.mockResolvedValueOnce({...base,lobby:{...base.lobby,locked:true,withBots:true}});
  const view=render(<RelayVersusLobby channelId="voice-1" onClose={vi.fn()} />);
  fireEvent.click(await view.findByRole('button',{name:'Fill with bots and lock'}));
  await view.findByText('Teams locked with bots');
  expect(view.getAllByText('Training bot')).toHaveLength(3);
  expect(request).toHaveBeenLastCalledWith('POST',url,expect.objectContaining({
    body:{action:'lock',lobbyId:'fixture',withBots:true},
  }));
});
