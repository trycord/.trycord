// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { BotInstallManagementApi as Installs, type BotInstallation } from '../../src/platform/botInstallManagementApi';
import { DeveloperApi as Dev } from '../../src/platform/developerApi';
import { places } from '../../src/platform/places';
vi.mock('../../src/platform/places', async importOriginal => ({ ...(await importOriginal<typeof import('../../src/platform/places')>()), loadPlaces: vi.fn() }));
import { session } from '../../src/platform/session';
import { DeveloperConsole } from '../../src/screens/DeveloperConsole';

const source = { id: 'source', name: 'Weather', ownerUserId: 'owner', status: 'active' };
const install: BotInstallation = { id: 'install-1', applicationId: source.id, applicationName: source.name, childApplicationId: 'child',
  serverId: 'target', serverName: 'Target community', scopes: ['messages:write'], installedAt: '2026-01-01T10:00:00Z', revokedAt: null };
const grants = [{ name: 'messages:write', description: 'Post messages' }];
const link = { id: 'invite-1', scopes: ['messages:write'], createdAt: '2026-01-01T10:00:00Z', expiresAt: '2099-01-01T10:00:00Z', revokedAt: null };
const code = 'x'.repeat(43);
let previous = places.get();

beforeEach(() => {
  previous = places.get();
  places.set({ ...previous, servers: [
    { id: 'home', name: 'Source community', is_owner: true },
    { id: 'target', name: 'Target community', permissions: ['MANAGE_SERVER'] },
    { id: 'other', name: 'View only', permissions: ['VIEW_CHANNEL'] },
  ] });
  vi.spyOn(Dev, 'apps').mockImplementation(async id => ({ applications: id === 'home' ? [source] : id === 'target' ?
    [{ ...source, id: 'child', installationId: install.id }] : [] }));
  vi.spyOn(Dev, 'instance').mockResolvedValue({ name: 'Local', apiVersion: '1', eventVersion: 1, features: { botInstallLinks: true } });
  vi.spyOn(Dev, 'scopes').mockResolvedValue({ groups: [] });
  vi.spyOn(Installs, 'community').mockImplementation(async id => ({ installations: id === 'target' ? [install] : [] }));
});

afterEach(() => {
  cleanup(); vi.restoreAllMocks(); places.set(previous); session.set({ status: 'signed-out', user: null, error: null });
  document.querySelector('base')?.remove();
  window.history.replaceState(null, '', '/');
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined });
});

async function selectAs(viewer: string, id: string) {
  session.set({ status: 'signed-in', user: { id: viewer, username: viewer, displayName: viewer }, error: null });
  places.set({ ...places.get(), status: 'ready', servers: places.get().servers.filter(row => row.id === id) });
  render(<DeveloperConsole section="applications" />);
  if (id === 'home') await screen.findByRole('button', { name: 'Manage Weather' });
  if (id === 'target') fireEvent.click(await screen.findByText('Target community', { exact: true }));
}

it('issues only selected scopes, copies a mounted URL once and revokes a link without removing installations', async () => {
  const base = document.createElement('base');base.setAttribute('href','/app/');document.head.append(base);
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
  vi.spyOn(Installs, 'invites').mockResolvedValueOnce({ invites: [], scopes: grants })
    .mockResolvedValueOnce({ invites: [link], scopes: grants }).mockResolvedValue({ invites: [{ ...link, revokedAt: '2026-01-02T10:00:00Z' }], scopes: grants });
  vi.spyOn(Installs, 'installations').mockResolvedValue({ installations: [install] });
  const create = vi.spyOn(Installs, 'createInvite').mockResolvedValue({ invite: link, code });
  const revoke = vi.spyOn(Installs, 'revokeInvite').mockResolvedValue({ ok: true });
  const uninstall = vi.spyOn(Installs, 'uninstall').mockResolvedValue({ ok: true });
  await selectAs('owner', 'home');
  fireEvent.click(screen.getByRole("button", { name: "Manage Weather" }));
  fireEvent.click(screen.getByRole('button', { name: 'Installation' }));
  const submit = await screen.findByRole('button', { name: 'Review install link' });
  expect(submit.hasAttribute('disabled')).toBe(true);
  fireEvent.click(screen.getByRole('checkbox', { name: /messages:write/ }));
  fireEvent.change(screen.getByRole('spinbutton', { name: 'Expires after (hours)' }), { target: { value: '12' } });
  fireEvent.click(submit);
  const review = screen.getByRole('region', { name: 'Review install link' });
  expect(within(review).getByText(/not locked to a destination/)).toBeTruthy();
  expect(within(review).getByText(/12 hours after creation/)).toBeTruthy();
  expect(within(review).getByText('messages:write')).toBeTruthy();
  expect(create).not.toHaveBeenCalled();
  fireEvent.click(within(review).getByRole('button', { name: 'Create bot install link' }));
  const field = await screen.findByRole('textbox', { name: 'Bot install URL' }) as HTMLInputElement;
  expect(create).toHaveBeenCalledWith(source.id, { scopes: ['messages:write'], expiresInHours: 12 });
  const url = location.origin + '/app/bot-install/' + code;
  expect(field.value).toBe(url);
  fireEvent.click(screen.getByRole('button', { name: 'Copy bot install link' }));
  await waitFor(() => expect(writeText).toHaveBeenCalledWith(url));
  fireEvent.click(screen.getByRole('button', { name: 'Done with link' }));
  expect(screen.queryByRole('textbox', { name: 'Bot install URL' })).toBeNull();
  fireEvent.click(await screen.findByRole('button', { name: 'Revoke install link' }));
  const confirm = screen.getByRole('dialog',{ name: 'Revoke bot install link?' });
  expect(revoke).not.toHaveBeenCalled();
  fireEvent.click(within(confirm).getByRole('button', { name: 'Revoke install link' }));
  await waitFor(() => expect(revoke).toHaveBeenCalledWith(source.id, link.id));
  expect(await screen.findByText('Revoked',{exact:true})).toBeTruthy();
  expect(uninstall).not.toHaveBeenCalled();
});

it('shows rotated installation tokens to owners once, not as part of the list', async () => {
  vi.spyOn(Installs, 'invites').mockResolvedValue({ invites: [], scopes: grants });
  vi.spyOn(Installs, 'installations').mockResolvedValue({ installations: [install] });
  const rotate = vi.spyOn(Installs, 'rotate').mockResolvedValue({ installation: install, token: 'fixture-only-new-secret' });
  await selectAs('owner', 'home');
  fireEvent.click(screen.getByRole("button", { name: "Manage Weather" }));
  fireEvent.click(screen.getByRole('button', { name: 'Installation' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Rotate installation token' }));
  expect(rotate).not.toHaveBeenCalled();
  fireEvent.click(within(screen.getByRole('dialog', { name: 'Rotate installation token?' })).getByRole('button', { name: 'Rotate installation token' }));
  const secret = await screen.findByRole('dialog', { name: 'One-time credential' });
  expect(within(secret).getByText('fixture-only-new-secret')).toBeTruthy();
  expect(rotate).toHaveBeenCalledWith(source.id, install.id);
  fireEvent.click(within(secret).getByRole('button', { name: 'Done' }));
  expect(screen.queryByText('fixture-only-new-secret')).toBeNull();
});

it('permits a target manager to remove a clone without exposing owner token or link controls', async () => {
  const remove = vi.spyOn(Installs, 'uninstall').mockResolvedValue({ ok: true });
  const ownerRead = vi.spyOn(Installs, 'invites');
  await selectAs('target-manager', 'target');
  expect(screen.queryByRole('button', { name: 'Installation' })).toBeNull();
  expect(screen.queryByRole('button', { name: /Rotate.*token/i })).toBeNull();
  fireEvent.click(await screen.findByRole('button', { name: 'Remove installation' }));
  expect(remove).not.toHaveBeenCalled();
  fireEvent.click(within(screen.getByRole('dialog', { name: 'Remove bot installation?' })).getByRole('button', { name: 'Remove installation' }));
  await waitFor(() => expect(remove).toHaveBeenCalledWith(install.id));
  expect(ownerRead).not.toHaveBeenCalled();
});

it('does not request the target install list from an unprivileged community selection', async () => {
  await selectAs('ordinary-viewer', 'other');
  await screen.findByText('No applications to manage yet');
  expect(Installs.community).not.toHaveBeenCalled();
});

it('preserves local bot management without querying a backend that does not advertise install links', async () => {
  vi.mocked(Dev.instance).mockResolvedValue({ name: 'Old instance', apiVersion: '1', eventVersion: 1 });
  const ownerRead = vi.spyOn(Installs, 'invites');
  await selectAs('owner', 'home');
  expect(await screen.findByText(/does not currently offer bot install links/)).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Installation' })).toBeNull();
  expect(screen.getByRole('button', { name: 'Create in Source community' })).toBeTruthy();
  expect(ownerRead).not.toHaveBeenCalled();
  expect(Installs.community).not.toHaveBeenCalled();
});

it('does not expose source link tools to a manager who did not own the original app', async () => {
  const ownerRead = vi.spyOn(Installs, 'invites');
  await selectAs('other-manager', 'home');
  fireEvent.click(screen.getByRole('button', { name: 'Manage Weather' }));
  expect(screen.queryByRole('button', { name: 'Installation' })).toBeNull();
  expect(screen.getByRole('button', { name: /^Edit$/ })).toBeTruthy();
  expect(ownerRead).not.toHaveBeenCalled();
});
