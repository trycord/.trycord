// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DmMessage } from '../../src/platform/api';
import { useHistoryReconnect } from '../../src/features/messages/useHistoryReconnect';

const gateway = vi.hoisted(() => ({ listeners: new Map<string, Set<(event: unknown) => void>>() }));
vi.mock('../../src/platform/legacy', () => ({
  realtime: {
    on(type: string, handler: (event: unknown) => void) {
      const current = gateway.listeners.get(type) ?? new Set();
      gateway.listeners.set(type, current);
      current.add(handler);
      return () => current.delete(handler);
    },
  },
  encrypted: { readRows: async (rows: unknown[]) => rows },
}));

const emit = (type: string, value?: unknown) => {
  for (const listener of gateway.listeners.get(type) ?? []) listener(value);
};
const row = (seq: number) => ({ id: 'm' + seq, seq, content: 'message ' + seq }) as DmMessage;
const defer = <T,>() => {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(res => { resolve = res; });
  return { promise, resolve };
};
function history(fetchAfter: (after: number, limit: number) => Promise<DmMessage[]>) {
  return renderHook(() => {
    const [rows, setRows] = useState<DmMessage[] | null>([row(10)]);
    const sync = useHistoryReconnect('scope', 'viewer', true, rows, setRows, fetchAfter);
    return { rows, setRows, sync };
  });
}
beforeEach(() => gateway.listeners.clear());
afterEach(cleanup);

describe('conversation reconnect', () => {
  it('uses the pre-disconnect checkpoint and merges multiple forward pages once', async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(Array.from({ length: 50 }, (_, i) => row(11 + i)))
      .mockResolvedValueOnce([row(61), row(62)]);
    const view = history(fetch);
    act(() => emit('status', 'offline'));
    act(() => view.result.current.setRows([row(10), { ...row(62), content: 'latest live text' }]));
    act(() => emit('open'));
    await waitFor(() => expect(view.result.current.rows).toHaveLength(53));
    expect(fetch.mock.calls).toEqual([[10, 50], [60, 50]]);
    expect(view.result.current.rows?.at(-1)?.content).toBe('latest live text');
  });

  it('does not reinsert a message deleted while still fetching and cancels on unmount', async () => {
    const pending = defer<DmMessage[]>();
    const fetch = vi.fn().mockReturnValueOnce(pending.promise);
    const view = history(fetch);
    act(() => { emit('status', 'offline'); emit('open'); });
    act(() => view.result.current.sync.noteDelete('m11'));
    await act(async () => { pending.resolve([row(11), row(12)]); });
    expect(view.result.current.rows?.map(r => r.seq)).toEqual([10, 12]);
    view.unmount();
    act(() => emit('open'));
    expect(fetch).toHaveBeenCalledOnce();
  });

  it('leaves old history intact on a stale response and retries from the same cursor', async () => {
    const fetch = vi.fn().mockResolvedValueOnce([row(9), row(10)]).mockResolvedValueOnce([row(11)]);
    const view = history(fetch);
    act(() => { emit('status', 'offline'); emit('open'); });
    await waitFor(() => expect(view.result.current.sync.needsRetry).toBe(true));
    expect(view.result.current.rows).toEqual([row(10)]);
    act(() => view.result.current.sync.retry());
    await waitFor(() => expect(view.result.current.rows).toEqual([row(10), row(11)]));
    expect(fetch.mock.calls).toEqual([[10, 50], [10, 50]]);
  });
});
