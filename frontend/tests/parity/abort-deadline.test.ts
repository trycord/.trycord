import { afterEach, describe, expect, it, vi } from 'vitest';
import { abortDeadline } from '../../src/platform/abortDeadline';
import { verifyNativeWebAccess } from '../../src/features/native/instanceBridge';

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('portable request deadlines', () => {
  it('aborts on time or caller cancellation and discards a finished deadline', () => {
    vi.useFakeTimers();
    const time = abortDeadline(300);
    const parent = new AbortController();
    const child = abortDeadline(300, parent.signal);
    const finished = abortDeadline(300, parent.signal);
    finished.close();
    parent.abort();
    expect(child.signal.aborted).toBe(true);
    vi.advanceTimersByTime(299);
    expect(time.signal.aborted).toBe(false);
    vi.advanceTimersByTime(1);
    expect(time.signal.aborted).toBe(true);
    expect(finished.signal.aborted).toBe(false);
    time.close(); child.close();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('can verify a native instance identity with no newer static signal APIs', async () => {
    const response = new Response(JSON.stringify({ instanceId: 'approved' }));
    vi.stubGlobal('AbortSignal', class {});
    const fetch = vi.fn().mockResolvedValueOnce(response.clone()).mockResolvedValueOnce(response);
    vi.stubGlobal('fetch', fetch);
    await expect(verifyNativeWebAccess('https://instance.test', 'approved')).resolves.toBeUndefined();
    await expect(verifyNativeWebAccess('https://instance.test', 'wrong')).rejects.toThrow('different instance identity');
    expect(fetch).toHaveBeenCalledWith('https://instance.test/api/instance', expect.objectContaining({ credentials: 'omit', redirect: 'error' }));
  });
});
