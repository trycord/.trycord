// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import * as api from '../../src/platform/api';
import { AdminFederation } from '../../src/screens/AdminFederation';
vi.mock('../../src/screens/AdminCompatibility', () => ({ AdminContinuumTools: () => null }));

afterEach(() => { cleanup(); vi.restoreAllMocks(); });
const peer = { id: 'peer-id', name: 'Test peer', origin: 'https://peer.example.test', trust_status: 'pending' };
const doc = { instance_id: peer.id, enabled: true, protocol: 'trycord-continuum', protocol_version: '1.2', public_key: '-----BEGIN PUBLIC KEY-----\nfixture\n-----END PUBLIC KEY-----' };

it('shows a configuration link rather than live peer actions when disabled', async () => {
  const call = vi.spyOn(api, 'request').mockRejectedValue(new api.ApiError('DISABLED', 'Continuum is off.', 404));
  render(<AdminFederation />);
  expect((await screen.findByRole('link', { name: 'Open Configuration Centre' })).getAttribute('href')).toBe('/admin/settings');
  expect(screen.queryByRole('button', { name: 'Check instance' })).toBeNull();
  expect(call.mock.calls.map(([method]) => method)).toEqual(['GET']);
});

it('probes first, adds only after review, and requires separate trust approval', async () => {
  let linked = false;
  const call = vi.spyOn(api, 'request').mockImplementation(async (method, path) => {
    if (method === 'POST' && path.endsWith('/instances')) { linked = true; return peer as never; }
    if (method === 'PATCH') return { trust_status: 'trusted' } as never;
    if (path === '/.well-known/trycord') return doc as never;
    if (path.includes('/probe?origin=')) return { origin: peer.origin, discovery: doc } as never;
    if (path.endsWith('/instances')) return (linked ? [peer] : []) as never;
    return [] as never;
  });
  render(<AdminFederation />);
  fireEvent.change(await screen.findByLabelText('Remote instance origin'), { target: { value: peer.origin } });
  fireEvent.click(screen.getByRole('button', { name: 'Check instance' }));
  expect(await screen.findByRole('heading', { name: 'Review instance identity' })).toBeTruthy();
  expect(call.mock.calls.every(([method]) => method === 'GET')).toBe(true);
  fireEvent.change(screen.getByLabelText('Local display name'), { target: { value: peer.name } });
  fireEvent.click(screen.getByRole('button', { name: 'Add as pending' }));
  fireEvent.click(await screen.findByRole('button', { name: /^Trust$/ }));
  expect(call.mock.calls.filter(([method]) => method === 'PATCH')).toEqual([]);
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: /^Trust instance$/ }));
  expect(await screen.findByText('Test peer is now trusted.')).toBeTruthy();
  expect(call.mock.calls.filter(([method]) => method === 'POST' || method === 'PATCH')).toEqual([
    ['POST', '/api/continuum/instances', { body: { id: peer.id, name: peer.name, origin: peer.origin, public_key: doc.public_key } }],
    ['PATCH', '/api/continuum/instances/peer-id/trust', { body: { trust_status: 'trusted' } }],
  ]);
});

it('restores inbound report and relay workflows without writing until a moderator confirms', async () => {
  const { AdminFederatedReports } = await import('../../src/screens/AdminFederatedReports');
  const call = vi.spyOn(api, 'request').mockImplementation(async (method, path) => {
    if (method === 'POST' || method === 'DELETE') return { relayed: false, reason: 'Remote instance unavailable.' } as never;
    if (path.includes('/federation-reports')) return [{ id: 'report', reason: 'A report reason', actionable: true }] as never;
    if (path.endsWith('/members')) return [{ origin_instance_id: 'peer-id', origin_user_id: 'user-id', origin_community_id: 'community', display_name: 'Remote member' }] as never;
    if (path.endsWith('/messages')) return [{ origin_instance_id: 'peer-id', origin_message_id: 'message-id', origin_community_id: 'community', content: 'Relayed message' }] as never;
    return [] as never;
  });
  render(<AdminFederatedReports />);
  await screen.findByText('A report reason');
  fireEvent.click(await screen.findByRole('button', { name: 'Take back' }));
  let modal = screen.getByRole('dialog');
  fireEvent.change(within(modal).getByLabelText('Reason for the audit trail'), { target: { value: 'Fixture reason' } });
  expect(call.mock.calls.every(([method]) => method === 'GET')).toBe(true);
  fireEvent.click(within(modal).getByRole('button', { name: 'Take back message' }));
  await screen.findByText(/Applied here. The other instance was not notified/);
  fireEvent.click(await screen.findByLabelText('Moderate Remote member'));
  fireEvent.click(screen.getByRole('button', { name: /^Mute$/ }));
  modal = screen.getByRole('dialog');
  fireEvent.click(within(modal).getByRole('button', { name: /^Mute Remote member$/ }));
  expect(call.mock.calls.filter(([method]) => method !== 'GET')).toEqual([
    ['DELETE', '/api/continuum/moderation/messages/peer-id/message-id', { body: { reason: 'Fixture reason' } }],
    ['POST', '/api/continuum/moderation/members/peer-id/user-id', { body: { community_id: 'community', action: 'mute', reason: undefined } }],
  ]);
  await screen.findByText(/Applied here. The other instance was not notified/);
});
