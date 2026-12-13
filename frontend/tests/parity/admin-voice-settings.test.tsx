// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as api from '../../src/platform/api';
import { AdminVoiceSettings } from '../../src/screens/AdminVoiceSettings';

const path = '/api/admin/voice/settings';
const data = {
  owner: 'admin.voice', status: { pendingRestart: ['voice.mesh.turnPort'] },
  settings: [
    { key: 'voice.enabled', label: 'Enable voice and video', type: 'boolean', value: false, consequential: true },
    { key: 'voice.provider', label: 'Media server provider', type: 'string', value: 'mesh',
      allowed: ['mesh', 'cloudflare', 'sfu'], consequential: true },
    { key: 'voice.stageChannels', label: 'Allow stage channels', type: 'boolean', value: true },
    { key: 'voice.mesh.turnPort', label: 'Relay port', type: 'integer', value: 3478, source: 'instance',
      min: 1, max: 65535, restartRequired: true, writesOnSave: 'database' },
    { key: 'voice.mesh.stunkey', label: 'Relay credential', type: 'secret', value: 'do-not-display',
      source: 'environment', locked: true, lockedReason: 'Managed by the deployment.' },
    { key: 'voice.sfu.stunUrls', label: 'SFU STUN servers', type: 'list', value: [], writesOnSave: 'database' },
    { key: 'voice.sfu.endpoint', label: 'SFU endpoint', type: 'string', value: '', writesOnSave: 'deployment environment' },
  ],
};
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

function open() {
  const request = vi.spyOn(api, 'request').mockImplementation(async (method) => method === 'GET' ? data as never : { ok: true } as never);
  render(<AdminVoiceSettings />);
  return request;
}

describe('Admin voice settings', () => {
  it('switches provider views locally and shows source, restart state and credential presence only', async () => {
    const request = open();
    expect(await screen.findByText('Restart pending')).toBeTruthy();
    expect(screen.getByText('Instance override')).toBeTruthy();
    expect(screen.getByText(/Set in deployment/)).toBeTruthy();
    expect(screen.queryByText('do-not-display')).toBeNull();
    expect(screen.queryByLabelText('Relay credential')).toBeNull();
    fireEvent.click(screen.getByText('Inspect another provider'));
    fireEvent.click(screen.getByRole('button', { name: 'Third-party SFU' }));
    expect(screen.getByLabelText('SFU STUN servers')).toBeTruthy();
    expect(screen.queryByLabelText('Relay port')).toBeNull();
    expect((screen.getByLabelText('Media server provider') as HTMLSelectElement).value).toBe('mesh');
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('confirms consequential and environment writes before a canonical batch save', async () => {
    const request = open();
    fireEvent.change(await screen.findByLabelText('Media server provider'), { target: { value: 'sfu' } });
    fireEvent.change(screen.getByLabelText('SFU STUN servers'), { target: { value: ' stun:one.example, , stun:two.example ' } });
    fireEvent.change(screen.getByLabelText('SFU endpoint'), { target: { value: 'https://media.example' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save voice settings' }));
    const dialog = screen.getByRole('dialog');
    expect(request).toHaveBeenCalledTimes(1);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(request).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Save voice settings' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Confirm changes' }));
    await waitFor(() => expect(request).toHaveBeenCalledWith('PUT', path, { body: {
      'voice.provider': 'sfu', 'voice.sfu.stunUrls': ['stun:one.example', 'stun:two.example'],
      'voice.sfu.endpoint': 'https://media.example', __confirm: true,
    } }));
    expect(await screen.findByText('Voice settings saved.')).toBeTruthy();
  });

  it('resets the saved non-secret override only after confirmation', async () => {
    const request = open();
    fireEvent.click(await screen.findByRole('button', { name: 'Reset Relay port' }));
    expect(request).toHaveBeenCalledTimes(1);
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Reset setting' }));
    await waitFor(() => expect(request).toHaveBeenCalledWith('DELETE', path + '/voice.mesh.turnPort'));
    expect(await screen.findByText('Relay port reset.')).toBeTruthy();
  });

  it('does not contact providers until requested, and confirms a specific live check', async () => {
    const request = open();
    request.mockImplementation(async (method, url) => {
      if (url === path) return data as never;
      if (method === 'GET') return { providers: [{ id: 'mesh', state: 'configured', inForce: true }],
        stack: { running: false, listenPort: 3478, relayPorts: { from: 3479, to: 3578 } } } as never;
      return { ok: true, degraded: true, detail: 'Local listener answered; WAN not verified.' } as never;
    });
    fireEvent.click(await screen.findByText('Provider diagnostics and local relay console'));
    expect(request).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Load diagnostics' }));
    expect(await screen.findByText('3479–3578')).toBeTruthy();
    fireEvent.click(await screen.findByRole('button', { name: 'Test Self-hosted mesh' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' }));
    expect(request.mock.calls.filter(([method]) => method === 'POST')).toEqual([]);
    fireEvent.click(screen.getByRole('button', { name: 'Test Self-hosted mesh' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Run provider check' }));
    await screen.findByText('Local listener answered; WAN not verified.');
    expect(request).toHaveBeenCalledWith('POST', '/api/voice/providers/mesh/check', { body: {} });
    expect(screen.getByText('Needs attention · Active provider')).toBeTruthy();
  });

  it('never renders a local-console ticket returned with an off-host URL', async () => {
    const request = open();
    request.mockImplementation(async (method) => method === 'GET' ? data as never
      : { url: 'http://example.test/?ticket=must-not-render', expiresIn: 60 } as never);
    fireEvent.click(await screen.findByText('Provider diagnostics and local relay console'));
    fireEvent.click(screen.getByRole('button', { name: 'Prepare local console link' }));
    expect(await screen.findByText('A verified loopback link could not be created for the local console.')).toBeTruthy();
    expect(screen.queryByRole('link', { name: /Open local voice console/ })).toBeNull();
    expect(document.body.textContent).not.toContain('must-not-render');
  });

  it('preserves the draft when the server refuses a save', async () => {
    const request = open();
    request.mockImplementation(async method => {
      if (method === 'PUT') throw new Error('Concurrent change. Reload and try again.');
      return data as never;
    });
    fireEvent.click(await screen.findByLabelText('Allow stage channels'));
    fireEvent.click(screen.getByRole('button', { name: 'Save voice settings' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Concurrent change');
    expect((screen.getByLabelText('Allow stage channels') as HTMLInputElement).checked).toBe(false);
  });
});
