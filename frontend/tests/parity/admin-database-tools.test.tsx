// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as api from '../../src/platform/api';
import { AdminDatabaseTools } from '../../src/screens/AdminDatabaseTools';

afterEach(() => { cleanup(); vi.restoreAllMocks(); });
const quota = { files: 2, used: 2 * 1024, limit: 32 * 1024 ** 2 };
const mockRequests = () => vi.spyOn(api, 'request').mockImplementation(async (method) => method === 'POST'
  ? { ok: true, backup: { tables: 7, rows: 13, gzippedBytes: 1500, path: '/private/sample.sql' } } as never
  : quota as never);

describe('Database operations', () => {
  it('distinguishes a signed-in SQLite account quota from instance storage', async () => {
    const request = mockRequests();
    render(<AdminDatabaseTools dialect="sqlite" onBackup={vi.fn()} />);
    expect(await screen.findByText('2 KiB')).toBeTruthy();
    expect(screen.getByText('32 MiB')).toBeTruthy();
    expect(screen.getByText('2')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Back up now' })).toBeNull();
    expect(request).toHaveBeenCalledWith('GET', '/api/attachments/quota', { signal: expect.any(AbortSignal) });
  });

  it('confirms an actual MySQL backup action, refreshes the list, and omits the private path', async () => {
    const request = mockRequests();
    const refresh = vi.fn();
    render(<AdminDatabaseTools dialect="mysql" onBackup={refresh} />);
    fireEvent.click(screen.getByRole('button', { name: 'Back up now' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' }));
    expect(request.mock.calls.filter(([method]) => method === 'POST')).toEqual([]);
    fireEvent.click(screen.getByRole('button', { name: 'Back up now' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Create host backup' }));
    expect(await screen.findByText(/Verified backup created on the host/)).toBeTruthy();
    expect(request).toHaveBeenCalledWith('POST', '/api/admin/database/backup', { timeoutMs: 120000 });
    expect(refresh).toHaveBeenCalledOnce();
    expect(document.body.textContent).not.toContain('/private/');
  });

  it('does not expose deployment details or claim completion on failure', async () => {
    const request = mockRequests();
    request.mockImplementation(async method => {
      if (method === 'POST') throw new Error('Internal path /private/ and credentials');
      return quota as never;
    });
    const refresh = vi.fn();
    render(<AdminDatabaseTools dialect="mysql" onBackup={refresh} />);
    fireEvent.click(screen.getByRole('button', { name: 'Back up now' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Create host backup' }));
    expect((await screen.findByRole('alert')).textContent).toContain('did not confirm');
    expect(document.body.textContent).not.toContain('/private/');
    expect(refresh).not.toHaveBeenCalled();
  });
});
