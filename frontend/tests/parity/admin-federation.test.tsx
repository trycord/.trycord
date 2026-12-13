// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import * as api from '../../src/platform/api';
import { AdminFederation } from '../../src/screens/AdminFederation';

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
  fireEvent.click(await screen.findByRole('button', { name: 'Trust', exact: true }));
  expect(call.mock.calls.filter(([method]) => method === 'PATCH')).toEqual([]);
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Trust instance', exact: true }));
  expect(await screen.findByText('Test peer is now trusted.')).toBeTruthy();
  expect(call.mock.calls.filter(([method]) => method === 'POST' || method === 'PATCH')).toEqual([
    ['POST', '/api/continuum/instances', { body: { id: peer.id, name: peer.name, origin: peer.origin, public_key: doc.public_key } }],
    ['PATCH', '/api/continuum/instances/peer-id/trust', { body: { trust_status: 'trusted' } }],
  ]);
});
