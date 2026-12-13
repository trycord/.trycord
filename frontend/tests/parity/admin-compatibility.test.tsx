// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import * as ApiModule from '../../src/platform/api';
import { platformAdminApi as api, type PlatformIdentity } from '../../src/platform/platformAdminApi';
import { ADMIN_COMPAT_ROUTES, logicalPath, matchRoute, resolveAdminSection, routeHref } from '../../src/platform/router';
import { AdminCommunityEnforcement, AdminContinuumTools, AdminDiagnostics } from '../../src/screens/AdminCompatibility';

afterEach(() => { cleanup(); vi.restoreAllMocks(); });
const identity = (permissions: string[]): PlatformIdentity => ({ userId: 'owner', role: 'operator', roleLabel: 'Operator', permissions });

it('keeps old Continuum and server aliases and opens exact diagnostics and federation reports', () => {
  const routes = [...ADMIN_COMPAT_ROUTES, '/admin/:section', '/admin/:section/:id'];
  for (const [path, section, id] of [
    ['/admin/continuum', 'federation'], ['/admin/diagnostics', 'diagnostics'],
    ['/admin/federated-reports', 'federated-reports'], ['/admin/servers/room', 'communities', 'room'],
    ['/admin/federation', 'federation'],
  ] as const) {
    const matched = matchRoute(routes, logicalPath(routeHref(path, '/app', true), '/app'));
    expect(matched?.rest).toEqual([]);
    expect(resolveAdminSection(matched!)).toBe(section);
    if (id) expect(matched?.params.id).toBe(id);
  }
  expect(matchRoute(routes, '/admin/continuum/not-a-record/extra')?.rest).toEqual(['extra']);
});

it('loads real diagnostic route and renders safe state instead of exposing arbitrary error details', async () => {
  const request = vi.spyOn(ApiModule, 'request').mockResolvedValue({
    overall: 'degraded', instanceId: 'Test host', version: 'test', subsystems: {
      database: { state: 'failed', detail: { error: 'sensitive not shown', root: 'private path', failures: 2 } },
    },
  });
  render(<AdminDiagnostics />);
  expect(await screen.findByText('Test host')).toBeTruthy();
  expect(screen.getByText('Failed')).toBeTruthy();
  expect(screen.queryByText(/sensitive not shown|private path/)).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Refresh diagnostics' }));
  expect(request).toHaveBeenCalledTimes(2);
  expect(request).toHaveBeenCalledWith('GET', '/api/admin/diagnostics', { signal: expect.any(AbortSignal), cache: 'no-store' });
});

it('asks before turning on Continuum and uses the canonical confirmed setting', async () => {
  const setting = { key: 'continuum.enabled', label: 'Continuum', type: 'boolean', value: false };
  vi.spyOn(api, 'settings').mockResolvedValue({ categories: [{ id: 'net', label: 'Network', settings: [setting] }], status: {} });
  const save = vi.spyOn(api, 'saveSetting').mockResolvedValue({ categories: [], status: {} });
  const changed = vi.fn();
  render(<AdminContinuumTools onChanged={changed} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Enable Continuum' }));
  const dialog = screen.getByRole('dialog',{ name: 'Enable Continuum?' });
  expect(save).not.toHaveBeenCalled();
  fireEvent.click(within(dialog).getByRole('button', { name: 'Confirm enable' }));
  expect(await screen.findByText('Continuum enabled.')).toBeTruthy();
  expect(save).toHaveBeenCalledWith('continuum.enabled', true, true);
  expect(changed).toHaveBeenCalledOnce();
});

it('restores a removed community only with restore permission, while enforce-only requires explicit removal confirmation', async () => {
  const request = vi.spyOn(ApiModule, 'request').mockResolvedValue({});
  const onSaved = vi.fn();
  const view = render(<AdminCommunityEnforcement id="room" label="Workshop" response={{ enforcement: null }}
    identity={identity(['platform.communities.enforce'])} onSaved={onSaved} />);
  fireEvent.click(screen.getByRole('button',{ name:'Remove community' }));
  const dialog = screen.getByRole('dialog');
  fireEvent.change(within(dialog).getByLabelText('Reason'),{ target:{ value:'fixture reason' }});
  const confirm = within(dialog).getByRole('button',{ name:'Confirm remove community' });
  expect(confirm.hasAttribute('disabled')).toBe(true);
  expect(request).not.toHaveBeenCalled();
  fireEvent.click(within(dialog).getByRole('checkbox'));
  fireEvent.click(confirm);
  expect(request).toHaveBeenCalledWith('POST','/api/admin/servers/room/remove',{body:{reason:'fixture reason',confirm:true}});
  await screen.findByRole('button',{ name:'Remove community' });
  view.rerender(<AdminCommunityEnforcement id="room" label="Workshop" response={{ enforcement: { state:'removed' } }}
    identity={identity(['platform.communities.restore'])} onSaved={onSaved} />);
  expect(screen.queryByRole('button',{ name:'Remove community' })).toBeNull();
  fireEvent.click(screen.getByRole('button',{ name:'Restore community' }));
  const restore = screen.getByRole('dialog');
  fireEvent.change(within(restore).getByLabelText('Reason'),{ target:{ value:'fixture restore' }});
  fireEvent.click(within(restore).getByRole('button',{name:'Confirm restore community'}));
  expect(request).toHaveBeenCalledWith('POST','/api/admin/servers/room/restore',{body:{reason:'fixture restore'}});
});

it('separates data request review from erasure and requires the typed backend confirmation', async () => {
  const { AdminDataRequests } = await import('../../src/screens/AdminDataRequests');
  const row = { id: 'fixture', username: 'test person', requestType: 'GDPR', status: 'DELETION_REQUESTED', reason: 'sensitive not shown' };
  const request = vi.spyOn(ApiModule, 'request').mockResolvedValueOnce([row]).mockResolvedValueOnce({})
    .mockResolvedValueOnce([{ ...row, status: 'UNDER_REVIEW' }]).mockResolvedValueOnce({})
    .mockResolvedValueOnce([{ ...row, status: 'DELETED' }]);
  render(<AdminDataRequests />);
  fireEvent.click(await screen.findByRole('button', { name: 'Approve request' }));
  expect(screen.queryByText('sensitive not shown')).toBeNull();
  const review = screen.getByRole('dialog',{ name: 'Approve request: test person' });
  fireEvent.click(within(review).getByRole('button', {name:'Confirm approve request'}));
  expect(await screen.findByText('Request approved for processing. No account data was erased.')).toBeTruthy();
  expect(request).toHaveBeenCalledWith('POST','/api/admin/gdpr/requests/fixture/review',{body:{decision:'APPROVE'}});
  fireEvent.click(await screen.findByRole('button', { name: 'Process erasure' }));
  const erase = screen.getByRole('dialog',{ name:'Process erasure: test person' });
  const button = within(erase).getByRole('button',{name:'Confirm process erasure'});
  expect(button.hasAttribute('disabled')).toBe(true);
  fireEvent.change(within(erase).getByRole('textbox'),{target:{value:'erase'}});
  expect(button.hasAttribute('disabled')).toBe(true);
  fireEvent.change(within(erase).getByRole('textbox'),{target:{value:'ERASE'}});
  fireEvent.click(button);
  expect(await screen.findByText('Account erasure processed.')).toBeTruthy();
  expect(request).toHaveBeenCalledWith('POST','/api/admin/gdpr/requests/fixture/process',{body:{confirm:'ERASE'}});
  await waitFor(() => expect(screen.queryByRole('button',{name:'Process erasure'})).toBeNull());
});
