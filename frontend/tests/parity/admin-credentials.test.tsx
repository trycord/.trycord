// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as api from '../../src/platform/api';
import { AdminCredentials } from '../../src/screens/AdminCredentials';

afterEach(() => { cleanup(); vi.restoreAllMocks(); });
const smtp = { key: 'mail.smtpPassword', label: 'SMTP password', category: 'mail', env: 'SMTP_PASSWORD', source: 'none', set: false, readable: null, canWrite: true };
const sfu = { key: 'voice.sfu.token', label: 'SFU token', category: 'voice-media', env: 'VOICE_SFU_TOKEN', source: 'environment', set: true, readable: true, canWrite: false };
const resend = { key: 'mail.resendApiKey', label: 'Resend API key', category: 'mail', source: 'instance', set: true, readable: true, canWrite: true };
const storage = { key: 'storage.s3SecretKey', label: 'Storage API key', category: 'storage', source: 'instance', set: true, readable: false, canWrite: true, canClear: false, clearReason: 'In use by storage' };

describe('administration credentials', () => {
  it('opens the write-only field from a matching service link without making a write', async () => {
    try {
      history.replaceState(null, '', '/admin/credentials/voice?edit=voice.cloudflare.appSecret');
      const call = vi.spyOn(api, 'request').mockResolvedValue({
        credentials: [{ ...sfu, key: 'voice.cloudflare.appSecret', label: 'Cloudflare application secret',
          source: 'none', set: false, readable: null, canWrite: true }],
      });
      render(<AdminCredentials item="voice" />);
      expect(await screen.findByRole('dialog', { name: 'Add Cloudflare application secret?' })).toBeTruthy();
      expect((screen.getByLabelText('New credential') as HTMLInputElement).type).toBe('password');
      expect(call.mock.calls.map(([method]) => method)).toEqual(['GET']);
    } finally { history.replaceState(null, '', '/'); }
  });

  it('shows metadata only, leaves host-managed values read-only, respects clear restrictions and resolves category deep links', async () => {
    const call = vi.spyOn(api, 'request').mockResolvedValue({ credentials: [smtp, sfu, resend, { ...storage, value: 'SHOULD NOT RENDER' }] });
    const view = render(<AdminCredentials />);
    await screen.findByText('SFU token');
    expect(screen.getByText('Host managed')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /replace sfu/i })).toBe(null);
    expect(screen.queryByRole('button', { name: /remove storage/i })).toBe(null);
    expect(screen.getByText('In use by storage')).toBeTruthy();
    expect(screen.getByText('Cannot be read by the server')).toBeTruthy();
    expect(screen.queryByText('SHOULD NOT RENDER')).toBe(null);
    view.rerender(<AdminCredentials item="voice" />);
    expect(screen.getByText('SFU token')).toBeTruthy();
    expect(screen.queryByText('SMTP password')).toBe(null);
    expect(call.mock.calls.map(([method]) => method)).toEqual(['GET']);
  });

  it('adds a credential only on submit, never echoes it, and retains updated status across categories', async () => {
    const call = vi.spyOn(api, 'request').mockResolvedValueOnce({ credentials: [smtp, sfu] })
      .mockResolvedValue({ credential: { ...smtp, source: 'instance', set: true, readable: true } });
    const view = render(<AdminCredentials />);
    fireEvent.click(await screen.findByRole('button', { name: 'Add SMTP password' }));
    let dialog = screen.getByRole('dialog');
    const input = within(dialog).getByLabelText('New credential') as HTMLInputElement;
    expect(input.type).toBe('password');
    fireEvent.change(input, { target: { value: 'disposable-fixture' } });
    expect(call).toHaveBeenCalledTimes(1);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add SMTP password' }));
    dialog = screen.getByRole('dialog');
    expect((within(dialog).getByLabelText('New credential') as HTMLInputElement).value).toBe('');
    fireEvent.change(within(dialog).getByLabelText('New credential'), { target: { value: 'second-fixture' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save credential' }));
    await screen.findByText('Credential saved. Its value will not be shown again.');
    expect(call).toHaveBeenLastCalledWith('PUT', '/api/admin/credentials/mail.smtpPassword', { body: { value: 'second-fixture' } });
    view.rerender(<AdminCredentials item="mail" />);
    expect(screen.getByRole('button', { name: 'Replace SMTP password' })).toBeTruthy();
  });

  it('requires explicit removal confirmation and reports a conflict without echoing the backend payload', async () => {
    const call = vi.spyOn(api, 'request').mockResolvedValueOnce({ credentials: [resend] })
      .mockRejectedValue(new api.ApiError('CONFLICT', 'SENSITIVE BACKEND PAYLOAD', 409));
    render(<AdminCredentials />);
    const manage = await screen.findByLabelText('Manage stored Resend API key');
    expect(manage.closest('details')?.open).toBe(false);
    fireEvent.click(manage);
    expect(manage.closest('details')?.open).toBe(true);
    fireEvent.click(await screen.findByRole('button', { name: 'Remove Resend API key' }));
    const dialog = screen.getByRole('dialog');
    expect(call).toHaveBeenCalledTimes(1);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Remove credential' }));
    await within(dialog).findByText(/change was blocked/);
    expect(screen.queryByText('SENSITIVE BACKEND PAYLOAD')).toBe(null);
    expect(call).toHaveBeenLastCalledWith('DELETE', '/api/admin/credentials/mail.resendApiKey', { body: { confirm: true } });
  });

  it('fails closed on an older backend without attempting a fallback write', async () => {
    const call = vi.spyOn(api, 'request').mockRejectedValue(new api.ApiError('NOT_FOUND', 'Not found', 404));
    render(<AdminCredentials />);
    await screen.findByText('This server version does not provide the credential manager.');
    expect(screen.queryByRole('button', { name: /add|replace|remove/i })).toBe(null);
    expect(call.mock.calls.map(([method]) => method)).toEqual(['GET']);
  });
});
