// @vitest-environment jsdom
import { StrictMode } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NativeLaunch } from '../../src/features/native/NativeLaunch';

class MockChannel {
  onmessage: (event: unknown) => void = () => {};
}

beforeEach(() => {
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  vi.stubGlobal('__TAURI__', { core: { Channel: MockChannel } });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

function deferred<T>() {
  let complete!: (result: T) => void;
  let fail!: (reason: unknown) => void;
  const promise = new Promise<T>((resolve, reject) => { complete = resolve; fail = reject; });
  return { promise, complete, fail };
}

describe('native launch updater', () => {
  it('only makes one real check under StrictMode, then continues on a current build', async () => {
    const invoke = vi.fn().mockResolvedValue({ status: 'current' });
    const onReady = vi.fn();
    render(<StrictMode><NativeLaunch invoke={invoke} onReady={onReady} /></StrictMode>);
    const progress = screen.getByRole('progressbar', { name: 'Update check in progress' });
    expect(progress.hasAttribute('aria-valuenow')).toBe(false);
    await screen.findByRole('heading', { name: 'Trycord is up to date' });
    await waitFor(() => expect(onReady).toHaveBeenCalledTimes(1));
    expect(invoke.mock.calls).toEqual([['native_update_check']]);
  });

  it('does not claim current when no signed feed is configured, then continues', async () => {
    const invoke = vi.fn().mockResolvedValue({ status: 'unconfigured' });
    const onReady = vi.fn();
    render(<NativeLaunch invoke={invoke} onReady={onReady} />);
    await screen.findByRole('heading', { name: 'No update feed configured' });
    await waitFor(() => expect(onReady).toHaveBeenCalledTimes(1));
    expect(screen.queryByText('Trycord is up to date')).toBeNull();
    expect(invoke.mock.calls).toEqual([['native_update_check']]);
  });

  it('hands store-managed apps off without invoking an updater', async () => {
    const invoke = vi.fn(); const onReady = vi.fn();
    render(<NativeLaunch mode="store" invoke={invoke} onReady={onReady} />);
    expect(screen.getByText('Your app store manages updates for this installation.')).toBeTruthy();
    await waitFor(() => expect(onReady).toHaveBeenCalledTimes(1));
    expect(invoke).not.toHaveBeenCalled();
  });

  it('does not install automatically or hand off while applying a chosen version', async () => {
    const update = deferred<void>();
    const invoke = vi.fn().mockResolvedValueOnce({ status: 'available', version: '2.5.0-rc.3' })
      .mockImplementationOnce(() => update.promise);
    const onReady = vi.fn();
    render(<NativeLaunch invoke={invoke} onReady={onReady} />);
    const install = await screen.findByRole('button', { name: 'Install update' });
    expect(invoke.mock.calls).toEqual([['native_update_check']]);
    expect(onReady).not.toHaveBeenCalled();
    fireEvent.click(install);
    expect(screen.getByRole('progressbar', { name: 'Preparing update' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Continue without updating' })).toBeNull();
    expect(onReady).not.toHaveBeenCalled();
    expect(invoke.mock.calls[1]).toEqual(['native_update_install', { expectedVersion: '2.5.0-rc.3', progress: expect.any(MockChannel) }]);
    await act(async () => update.complete(undefined));
    await screen.findByRole('heading', { name: 'Update applied' });
    await waitFor(() => expect(onReady).toHaveBeenCalledTimes(1));
  });

  it('installs an official automatic update once under StrictMode without a second click', async () => {
    const update = deferred<void>();
    const invoke = vi.fn().mockResolvedValueOnce({ status: 'available', version: '1.0.0-rc3', automatic: true })
      .mockImplementationOnce(() => update.promise);
    const onReady = vi.fn();
    render(<StrictMode><NativeLaunch invoke={invoke} onReady={onReady} /></StrictMode>);
    await screen.findByRole('heading', { name: 'Preparing Trycord 1.0.0-rc3' });
    expect(invoke.mock.calls).toEqual([
      ['native_update_check'], ['native_update_install', { expectedVersion: '1.0.0-rc3', progress: expect.any(MockChannel) }],
    ]);
    expect(screen.queryByRole('button', { name: 'Install update' })).toBeNull();
    expect(onReady).not.toHaveBeenCalled();
    await act(async () => update.complete(undefined));
    await waitFor(() => expect(onReady).toHaveBeenCalledTimes(1));
  });

  it('uses streamed byte counts and never treats 100% as a verified install', async () => {
    const update = deferred<void>();
    const invoke = vi.fn().mockResolvedValueOnce({ status: 'available', version: '1.2.4', automatic: true })
      .mockImplementationOnce(() => update.promise);
    render(<NativeLaunch invoke={invoke} onReady={vi.fn()} />);
    await screen.findByRole('heading', { name: 'Preparing Trycord 1.2.4' });
    const channel: MockChannel = invoke.mock.calls[1]![1]!.progress;
    act(() => channel.onmessage({ stage: 'downloading', downloadedBytes: 512, totalBytes: null }));
    let progress = screen.getByRole('progressbar', { name: 'Update download progress' });
    expect(progress.hasAttribute('aria-valuenow')).toBe(false);
    expect(screen.getByText('512 B downloaded')).toBeTruthy();

    act(() => channel.onmessage({ stage: 'downloading', downloadedBytes: 1024, totalBytes: 4096 }));
    progress = screen.getByRole('progressbar', { name: 'Update download progress' });
    expect(progress.getAttribute('aria-valuenow')).toBe('25');
    expect(progress.getAttribute('aria-valuetext')).toBe('1.0 KiB of 4.0 KiB');
    expect(screen.getByText('25%')).toBeTruthy();
    act(() => channel.onmessage({ stage: 'downloading', downloadedBytes: 1024, totalBytes: 1024 }));
    expect(progress.getAttribute('aria-valuenow')).toBe('25');

    act(() => channel.onmessage({ stage: 'downloading', downloadedBytes: 4096, totalBytes: 4096 }));
    expect(progress.getAttribute('aria-valuenow')).toBe('100');
    expect(screen.queryByText('The update is verified.', { exact: false })).toBeNull();

    act(() => channel.onmessage({ stage: 'verifying' }));
    expect(screen.getByRole('progressbar', { name: 'Verifying update signature' }).hasAttribute('aria-valuenow')).toBe(false);
    act(() => channel.onmessage({ stage: 'downloading', downloadedBytes: 4100, totalBytes: 4096 }));
    expect(screen.getByRole('heading', { name: 'Verifying the update' })).toBeTruthy();

    act(() => channel.onmessage({ stage: 'handoff' }));
    expect(screen.getByRole('heading', { name: 'Starting the installer' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Continue without updating' })).toBeNull();
    await act(async () => update.fail(new Error('installer could not start')));
    expect(screen.getByRole('heading', { name: 'Could not install the update' })).toBeTruthy();
    act(() => channel.onmessage({ stage: 'handoff' }));
    expect(screen.getByRole('heading', { name: 'Could not install the update' })).toBeTruthy();
  });

  it('does not start an install without the native channel transport', async () => {
    vi.stubGlobal('__TAURI__', undefined);
    const invoke = vi.fn().mockResolvedValueOnce({ status: 'available', version: '1.2.4', automatic: true });
    const onReady = vi.fn();
    render(<NativeLaunch invoke={invoke} onReady={onReady} />);
    await screen.findByRole('heading', { name: 'Could not install the update' });
    expect(invoke.mock.calls).toEqual([['native_update_check']]);
    fireEvent.click(screen.getByRole('button', { name: 'Continue without updating' }));
    expect(onReady).toHaveBeenCalledTimes(1);
  });

  it('offers the installed version if an automatic update fails verification', async () => {
    const invoke = vi.fn().mockResolvedValueOnce({ status: 'available', version: '1.0.0-rc3', automatic: true })
      .mockRejectedValueOnce(new Error('signature verification failed'));
    const onReady = vi.fn();
    render(<NativeLaunch invoke={invoke} onReady={onReady} />);
    await screen.findByRole('heading', { name: 'Could not install the update' });
    fireEvent.click(screen.getByRole('button', { name: 'Continue without updating' }));
    expect(onReady).toHaveBeenCalledTimes(1);
    expect(invoke).toHaveBeenCalledTimes(2);
  });

  it('recovers after a failed check and does not display raw updater failure details', async () => {
    const invoke = vi.fn().mockRejectedValueOnce(new Error('secret-in-error'))
      .mockResolvedValueOnce({ status: 'current' });
    const onReady = vi.fn();
    render(<NativeLaunch invoke={invoke} onReady={onReady} />);
    await screen.findByRole('heading', { name: 'Could not check for updates' });
    expect(screen.queryByText(/secret-in-error/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Check again' }));
    await screen.findByRole('heading', { name: 'Trycord is up to date' });
    await waitFor(() => expect(onReady).toHaveBeenCalledTimes(1));
    expect(invoke.mock.calls).toEqual([['native_update_check'], ['native_update_check']]);
  });

  it('rechecks the feed after an install error and uses only the newly checked version', async () => {
    const invoke = vi.fn().mockResolvedValueOnce({ status: 'available', version: '1.2.3' })
      .mockRejectedValueOnce(new Error('native installation failed'))
      .mockResolvedValueOnce({ status: 'available', version: '1.2.4' });
    const onReady = vi.fn();
    render(<NativeLaunch invoke={invoke} onReady={onReady} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Install update' }));
    await screen.findByRole('heading', { name: 'Could not install the update' });
    fireEvent.click(screen.getByRole('button', { name: 'Check again' }));
    await screen.findByText('Trycord 1.2.4 is ready to install.');
    expect(onReady).not.toHaveBeenCalled();
    expect(invoke.mock.calls).toEqual([
      ['native_update_check'], ['native_update_install', { expectedVersion: '1.2.3', progress: expect.any(MockChannel) }], ['native_update_check'],
    ]);
    fireEvent.click(screen.getByRole('button', { name: 'Continue without updating' }));
    expect(onReady).toHaveBeenCalledTimes(1);
  });

  it('ignores a late result after continuing during an offline check', async () => {
    const pending = deferred<unknown>();
    const invoke = vi.fn().mockImplementation(() => pending.promise);
    const onReady = vi.fn();
    render(<NativeLaunch invoke={invoke} onReady={onReady} />);
    await waitFor(() => expect(invoke).toHaveBeenCalledTimes(1));
    const skip = screen.getByRole('button', { name: 'Continue without updating' });
    fireEvent.click(skip); fireEvent.click(skip);
    await act(async () => pending.complete({ status: 'available', version: '1.0.0', automatic: true }));
    expect(onReady).toHaveBeenCalledTimes(1);
    expect(invoke).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button', { name: 'Install update' })).toBeNull();
  });
});
