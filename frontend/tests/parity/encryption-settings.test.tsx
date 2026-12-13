// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EncryptionSettings } from '../../src/screens/EncryptionSettings';
import { session } from '../../src/platform/session';
import type { SessionUser } from '../../src/platform/api';

const keys = vi.hoisted(() => ({
  inspect: vi.fn(), register: vi.fn(), reveal: vi.fn(), backup: vi.fn(),
  revoke: vi.fn(), safety: vi.fn(), recover: vi.fn(),
}));
vi.mock('../../src/platform/legacy', () => ({ encryptionSettings: keys, createIcon: () => document.createElement('span') }));
vi.mock('../../src/platform/config', () => ({ backendUrl: () => 'https://test.invalid' }));

const firstDevice = { id: 'existing', label: 'Older device', fingerprint: 'AAAA11BB22CC' };
const local = { local: firstDevice, devices: [{ ...firstDevice, keyFingerprint: firstDevice.fingerprint }] };
const clean = { local: null, devices: [] };

beforeEach(() => {
  session.set({ status: 'signed-in', user: { id: 'member' } as SessionUser, error: null });
  localStorage.clear();
});
afterEach(() => { cleanup(); vi.resetAllMocks(); });

describe('Encryption settings', () => {
  it('distinguishes loading, failed device check, retry and empty devices without exposing a recovery form before the check', async () => {
    keys.inspect.mockRejectedValueOnce(new Error('Device server unavailable')).mockResolvedValueOnce(clean);
    render(<EncryptionSettings />);
    expect(screen.getByText('Reading encryption devices…')).toBeTruthy();
    expect(screen.queryByLabelText('Recovery key')).toBeNull();
    await screen.findByText(/Could not read your encryption devices/);
    fireEvent.click(screen.getByRole('button', { name: 'Retry device check' }));
    expect(await screen.findByText('No encryption devices are registered.')).toBeTruthy();
    expect(screen.getByLabelText('Recovery key')).toBeTruthy();
  });

  it('only reads and renders the key after deliberate reveal, and hides it on close', async () => {
    keys.inspect.mockResolvedValue(local);
    keys.reveal.mockResolvedValue('fixture-recovery-secret');
    render(<EncryptionSettings />);
    fireEvent.click(await screen.findByRole('button', { name: 'Show recovery key' }));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText('The key is hidden.')).toBeTruthy();
    expect(keys.reveal).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Reveal recovery key' }));
    expect(await screen.findByText('fixture-recovery-secret')).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Hide and close' }));
    await waitFor(() => expect(screen.queryByText('fixture-recovery-secret')).toBeNull());
    expect(keys.reveal).toHaveBeenCalledExactlyOnceWith('member');
  });

  it('warns that a new backup replaces the account backup before making the real save', async () => {
    keys.inspect.mockResolvedValue(local);
    keys.backup.mockResolvedValue(undefined);
    render(<EncryptionSettings />);
    fireEvent.click(await screen.findByRole('button', { name: 'Back up keys' }));
    expect(screen.getByText(/Saving a backup from this browser replaces/)).toBeTruthy();
    expect(keys.backup).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Save encrypted backup' }));
    expect(await screen.findByText('Encrypted key backup saved.')).toBeTruthy();
    expect(keys.backup).toHaveBeenCalledExactlyOnceWith('member');
  });

  it('requires an independent comparison before storing only a browser-local note, and highlights changes', async () => {
    keys.inspect.mockResolvedValue(local);
    keys.safety.mockResolvedValueOnce({ display: '12345 67890', digits: '1234567890' })
      .mockResolvedValueOnce({ display: '11111 22222', digits: '1111122222' });
    render(<EncryptionSettings />);
    await screen.findByText('Older device · This browser');
    fireEvent.change(screen.getByLabelText('Other person’s user ID'), { target: { value: 'friend' } });
    fireEvent.click(screen.getByRole('button', { name: 'Show safety number' }));
    const save = await screen.findByRole('button', { name: 'Save comparison on this browser' }) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    fireEvent.click(screen.getByRole('checkbox', { name: /We compared every digit/ }));
    fireEvent.click(save);
    expect(screen.getByText('Compared and saved on this browser only.')).toBeTruthy();
    expect(localStorage.getItem('trycord.appearance.e2ee-verified:["https://test.invalid","member","friend"]')).toBe('1234567890');
    fireEvent.click(screen.getByRole('button', { name: 'Show safety number' }));
    expect(await screen.findByText(/This differs from the number you saved here/)).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Save comparison on this browser' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('uses the existing recovery key only to recover, clears the input, and reports wrong key or success', async () => {
    keys.inspect.mockResolvedValueOnce(clean).mockResolvedValueOnce(local);
    keys.recover.mockRejectedValueOnce(new DOMException('cipher failure', 'OperationError')).mockResolvedValueOnce(undefined);
    render(<EncryptionSettings />);
    const field = await screen.findByLabelText('Recovery key') as HTMLInputElement;
    expect(field.type).toBe('password');
    fireEvent.change(field, { target: { value: 'wrong-key' } });
    fireEvent.click(screen.getByRole('button', { name: 'Recover this browser' }));
    expect(await screen.findByText(/This recovery key did not open the saved backup/)).toBeTruthy();
    expect(field.value).toBe('');
    fireEvent.change(field, { target: { value: 'matching-key' } });
    fireEvent.click(screen.getByRole('button', { name: 'Recover this browser' }));
    expect(await screen.findByText(/This browser was recovered as a new device/)).toBeTruthy();
    expect(screen.queryByLabelText('Recovery key')).toBeNull();
    expect(keys.recover.mock.calls).toEqual([['member', 'wrong-key'], ['member', 'matching-key']]);
  });

  it('clears exposed key material immediately when the signed-in account ends', async () => {
    keys.inspect.mockResolvedValue(local);
    keys.reveal.mockResolvedValue('fixture-recovery-secret');
    render(<EncryptionSettings />);
    fireEvent.click(await screen.findByRole('button', { name: 'Show recovery key' }));
    fireEvent.click(screen.getByRole('button', { name: 'Reveal recovery key' }));
    await screen.findByText('fixture-recovery-secret');
    act(() => session.set({ status: 'signed-out', user: null, error: null }));
    expect(screen.queryByText('fixture-recovery-secret')).toBeNull();
  });
});
