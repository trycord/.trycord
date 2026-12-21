// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../src/platform/api';
import { ContinuumApi as Continuum, DeveloperApi as Dev } from '../../src/platform/developerApi';
import { session } from '../../src/platform/session';
import { federatedLocation } from '../../src/platform/federatedRoutes';
import { usePathname } from '../../src/platform/router';
import { FederatedWorkspace } from '../../src/screens/FederatedWorkspace';
import { places } from '../../src/platform/places';
vi.mock('../../src/platform/places', async importOriginal => ({ ...(await importOriginal<typeof import('../../src/platform/places')>()), loadPlaces: vi.fn() }));
import { DeveloperConsole } from '../../src/screens/DeveloperConsole';
import { ContinuumDirectory } from '../../src/screens/ContinuumDirectory';

const key = {id: 'a', name: 'Local SDK', kind: 'user', status: 'active', scopes: ['profile:read'], rateLimitPerMinute: 60};
const remote = {id: 'x', originInstanceId: 'peer', originCommunityId: 'studio', name: 'Remote Studio', originName: 'Nearby instance',
  relationship: 'discovered', channels: [{id: 'general', name: 'General', type: 'text'}]};

beforeEach(() => {
  vi.spyOn(Dev, 'keys').mockResolvedValue({keys: [key]});
  vi.spyOn(Dev, 'instance').mockResolvedValue({name: 'Local instance', apiVersion: '1', eventVersion: 1});
  vi.spyOn(Dev, 'scopes').mockResolvedValue({groups: [{name: 'account', scopes: [{name: 'profile:read', description: 'Read profile.'}]}]});
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); window.history.replaceState(null, '', '/'); });

describe('Developer console', () => {
  it('creates an explicitly scoped key and keeps its one-time value out of the list', async () => {
    const create = vi.spyOn(Dev, 'createKey').mockResolvedValue({key, secret: 'mock-value-never-stored'});
    render(<DeveloperConsole />);
    fireEvent.click(await screen.findByRole('button', {name: 'New API key'}));
    fireEvent.change(screen.getByLabelText('Key name'), {target: {value: ' SDK client '}});
    expect((screen.getByRole('button', {name: 'Create key'}) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByText('account', {exact: true}));
    fireEvent.click(screen.getByRole('checkbox', {name: /profile:read/}));
    fireEvent.click(screen.getByRole('button', {name: 'Create key'}));
    await waitFor(() => expect(create).toHaveBeenCalledWith({name: 'SDK client', scopes: ['profile:read']}));
    const credential = await screen.findByRole('dialog', {name: 'One-time credential'});
    expect(within(credential).getByText('mock-value-never-stored')).toBeTruthy();
    fireEvent.click(within(credential).getByRole('button', {name: 'Done'}));
    expect(screen.queryByText('mock-value-never-stored')).toBeNull();
    expect(localStorage.getItem('mock-value-never-stored')).toBeNull();
  });

  it('asks before revocation and sends it only after confirmation', async () => {
    const revoke = vi.spyOn(Dev, 'revokeKey').mockResolvedValue({});
    render(<DeveloperConsole />);
    fireEvent.click(await screen.findByRole('button', {name: 'Revoke'}));
    expect(revoke).not.toHaveBeenCalled();
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', {name: 'Revoke key'}));
    await waitFor(() => expect(revoke).toHaveBeenCalledWith(key.id));
  });

  it('does not expose application creation if the community API returns forbidden', async () => {
    const original = places.get();
    places.set({...original, status: 'ready', servers: [{id: 'c', name: 'Community', is_owner: true}]});
    try {
      const read = vi.spyOn(Dev, 'apps').mockRejectedValue(new ApiError('PERMISSION_DENIED', 'Management unavailable', 403));
      render(<DeveloperConsole section="applications" />);
      expect(await screen.findByText('Applications could not be loaded.',{exact:false})).toBeTruthy();
      expect(screen.queryByRole('button', {name: 'Create in Community'})).toBeNull();
      expect(read.mock.calls[0]?.[0]).toBe('c');
    } finally {cleanup(); places.set(original);}
  });

  it('does not read unmanaged sources and keeps other managed apps when one source fails', async () => {
    const original = places.get();
    places.set({ ...original, status: 'ready', servers: [
      { id: 'home', name: 'Harbor', is_owner: true },
      { id: 'denied', name: 'No listing', permissions: ['MANAGE_SERVER'] },
      { id: 'other', name: 'Ordinary membership', permissions: [] },
    ] });
    try {
      const read = vi.spyOn(Dev, 'apps').mockImplementation(async id => {
        if(id === 'denied') throw new ApiError('PERMISSION_DENIED','Denied',403);
        return { applications: [
          { id: 'space', name: 'Workshop Bot', status: 'active' },
          { id: 'copy', name: 'Installed copy', installationId: 'clone', status: 'active' },
        ] };
      });
      render(<DeveloperConsole section="applications" />);
      expect(await screen.findByRole('button',{name:'Manage Workshop Bot'})).toBeTruthy();
      expect(screen.queryByRole('combobox',{name:'Community'})).toBeNull();
      expect(screen.queryByRole('button',{name:'Manage Installed copy'})).toBeNull();
      expect(screen.getByText(/Some applications could not be loaded/)).toBeTruthy();
      expect(read.mock.calls.map(args=>args[0]).sort()).toEqual(['denied','home']);
      fireEvent.change(screen.getByRole('searchbox',{name:'Search applications'}),{target:{value:'no matches'}});
      expect(screen.getByText('No matching applications')).toBeTruthy();
      fireEvent.click(screen.getByRole('button',{name:'Clear search'}));
      fireEvent.click(screen.getByRole('button',{name:'Manage Workshop Bot'}));
      expect(window.location.search).toBe('?app=space');
      expect(screen.getByText('Source community')).toBeTruthy();
    } finally {cleanup(); places.set(original);}
  });

  it('keeps command registration independent from bot credentials', async () => {
    const original = places.get();
    places.set({...original, status: 'ready', servers: [{id: 'c', name: 'Community', is_owner: true}]});
    try {
      vi.spyOn(Dev, 'apps').mockResolvedValue({applications: [{id: 'b', name: 'Harbor Guide', status: 'active'}]});
      vi.spyOn(Dev, 'commands').mockResolvedValue({commands: []});
      const register = vi.spyOn(Dev, 'registerCommand').mockResolvedValue({command: {id: 'hello', name: 'hello', response: 'Hello!'}});
      render(<DeveloperConsole section="applications" />);
      fireEvent.click(await screen.findByRole('button', {name: 'Manage Harbor Guide'}));
      const sections = screen.getByRole('navigation', {name: 'Application sections'});
      expect(within(sections).getByRole('button', {name: 'General information'}).getAttribute('aria-pressed')).toBe('true');
      fireEvent.click(within(sections).getByRole('button', {name: 'Bot'}));
      expect(screen.getByRole('button', {name: 'Rotate token'})).toBeTruthy();
      expect(screen.queryByRole('button', {name: 'Register command'})).toBeNull();
      fireEvent.click(within(sections).getByRole('button', {name: 'Commands'}));
      expect(screen.queryByRole('button', {name: 'Rotate token'})).toBeNull();
      fireEvent.change(await screen.findByLabelText('Command name'), {target: {value: 'hello'}});
      fireEvent.change(screen.getByLabelText('Command response'), {target: {value: 'Hello!'}});
      fireEvent.click(screen.getByRole('button', {name: 'Register command'}));
      await waitFor(() => expect(register).toHaveBeenCalledWith('c', 'b', {name: 'hello', description: '', response: 'Hello!'}));
    } finally {cleanup(); places.set(original);}
  });

  it('uses the instance event vocabulary and confirms external event sharing before saving a webhook', async () => {
    const original = places.get();
    places.set({...original, status: 'ready', servers: [{id: 'c', name: 'Community', is_owner: true}]});
    try {
      vi.spyOn(Dev, 'hooks').mockResolvedValue({webhooks: []});
      vi.spyOn(Dev, 'subscriptions').mockResolvedValue({subscriptions: []});
      vi.spyOn(Dev, 'eventTypes').mockResolvedValue({types: ['message.created']});
      const create = vi.spyOn(Dev, 'createHook').mockResolvedValue({webhook: {id: 'h', name: 'Build notifications', active: true, secret: 'mock-signing-secret'}});
      render(<DeveloperConsole section="webhooks" />);
      fireEvent.click(screen.getByText('Community',{exact:true}));
      fireEvent.click(await screen.findByRole('button', {name: 'New webhook'}));
      fireEvent.change(screen.getByLabelText('Webhook name'), {target: {value: 'Build notifications'}});
      fireEvent.change(screen.getByLabelText('HTTPS endpoint'), {target: {value: 'https://receiver.example.test/events'}});
      fireEvent.click(await screen.findByRole('checkbox', {name: 'message.created'}));
      fireEvent.click(screen.getByRole('button', {name: 'Review delivery'}));
      expect(create).not.toHaveBeenCalled();
      fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', {name: 'Register webhook'}));
      await waitFor(() => expect(create).toHaveBeenCalledWith('c', {name: 'Build notifications', url: 'https://receiver.example.test/events', events: ['message.created']}));
      expect(within(await screen.findByRole('dialog', {name: 'One-time credential'})).getByText('mock-signing-secret')).toBeTruthy();
    } finally {cleanup(); places.set(original);}
  });
});

function ContinuumReaderRoute() {
  const match = federatedLocation(usePathname());
  return match ? <FederatedWorkspace instance={match.instance || ''} community={match.community || ''} channel={match.channel} />
    : <ContinuumDirectory />;
}

describe('Continuum reader', () => {
  afterEach(() => {
    cleanup();
    session.set({ status: 'signed-out', user: null, error: null });
    window.history.replaceState(null, '', '/');
  });
  it('filters a local directory, requests joining after confirmation and reads server-gated relayed content', async () => {
    vi.spyOn(Continuum, 'communities').mockResolvedValueOnce([remote]).mockResolvedValue([{...remote, relationship: 'joined'}]);
    const membership = vi.spyOn(Continuum, 'membership').mockResolvedValue({});
    vi.spyOn(Continuum, 'outgoing').mockResolvedValue([]);
    const history = vi.spyOn(Continuum, 'messages').mockResolvedValue([{id: 'row', author_display_name: 'Member', origin_channel_id: 'general', content: 'Relayed text'}]);
    session.set({ status: 'signed-in', user: { id: 'reader', username: 'reader', displayName: 'Reader' }, error: null });
    window.history.replaceState(null, '', '/federation');
    render(<ContinuumReaderRoute />);
    expect(await screen.findByText('Remote Studio')).toBeTruthy();
    fireEvent.change(screen.getByRole('searchbox'), {target: {value: 'unmatched'}});
    expect(screen.queryByText('Remote Studio')).toBeNull();
    fireEvent.change(screen.getByRole('searchbox'), {target: {value: 'Nearby'}});
    fireEvent.click(screen.getByRole('button', {name: 'Join community'}));
    expect(membership).not.toHaveBeenCalled();
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', {name: 'Join'}));
    expect(await screen.findByText('Relayed text')).toBeTruthy();
    expect(window.location.pathname).toBe('/federation/community/peer/studio');
    expect(screen.queryByRole('searchbox')).toBeNull();
    expect(membership).toHaveBeenCalledWith(remote, true);
    expect(history.mock.calls[0]?.[0]).toMatchObject({id: remote.id, relationship: 'joined'});
    expect(history.mock.calls[0]?.[2]).toBe('general');
  });
});
