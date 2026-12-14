import { useEffect, useLayoutEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { realtime, encrypted } from '../../platform/legacy';
import type { DmMessage } from '../../platform/api';
import { mergeInitialHistory } from './ConversationHistory';
import { messageRow } from './rows';

const PAGE_SIZE = 50;
const PAGE_BUDGET = 5;

function lastSequence(rows: DmMessage[] | null): number | null {
  if (!rows) return null;
  if (!rows.length) return 0;
  let latest = 0;
  for (const row of rows) if (typeof row.seq === 'number' && Number.isSafeInteger(row.seq)) {
    latest = Math.max(latest, row.seq);
  }
  return latest || null;
}

type FetchAfter = (after: number, limit: number) => Promise<DmMessage[]>;

export function useHistoryReconnect(
  conversationId: string,
  viewerId: string | undefined,
  enabled: boolean,
  rows: DmMessage[] | null,
  setRows: Dispatch<SetStateAction<DmMessage[] | null>>,
  fetchAfter: FetchAfter,
) {
  const snapshot = useRef(rows);
  const request = useRef(fetchAfter);
  const retryRef = useRef<() => void>(() => {});
  const deletedRef = useRef<(id: string) => void>(() => {});
  const [needsRetry, setNeedsRetry] = useState(false);

  useLayoutEffect(() => {
    snapshot.current = rows;
    request.current = fetchAfter;
  }, [rows, fetchAfter]);

  useEffect(() => {
    setNeedsRetry(false);
    if (!viewerId || !enabled) return;
    let stopped = false;
    let checkpoint: number | null = null;
    let generation = 0;
    let running = -1;
    const deleted = new Set<string>();

    async function recover() {
      if (stopped || running === generation) return;
      checkpoint ??= lastSequence(snapshot.current);
      if (checkpoint === null) return;
      const attempt = generation;
      const current = () => !stopped && attempt === generation;
      running = attempt;
      setNeedsRetry(false);
      try {
        for (let page = 0; page < PAGE_BUDGET; page++) {
          const after: number | null = checkpoint;
          if (after === null) return;
          const batch = await request.current(after, PAGE_SIZE);
          if (!current()) return;
          let last: number = after;
          for (const entry of batch) {
            // Forward pages must be strictly ascending. An older endpoint
            // that ignores the cursor must not repeat or regress the timeline.
            if (typeof entry.seq !== 'number' || !Number.isSafeInteger(entry.seq) || entry.seq <= last) {
              setNeedsRetry(true);
              return;
            }
            last = entry.seq;
          }
          if (batch.length) {
            const opened = await encrypted.readRows(batch, conversationId);
            if (!current()) return;
            const keep = opened.map(messageRow).filter(row => !deleted.has(row.id));
            if (keep.length) setRows(previous => mergeInitialHistory(keep, previous));
            checkpoint = last;
          }
          if (batch.length < PAGE_SIZE) {
            checkpoint = null;
            deleted.clear();
            return;
          }
        }
        setNeedsRetry(true);
      } catch {
        if (current()) setNeedsRetry(true);
      } finally {
        if (running === attempt) running = -1;
      }
    }

    const offStatus = realtime.on('status', status => {
      if (status !== 'offline') return;
      // Freeze before acknowledging later HTTP sends or new live frames.
      checkpoint ??= lastSequence(snapshot.current);
      generation++;
    });
    const offOpen = realtime.on('open', () => void recover());
    retryRef.current = () => void recover();
    deletedRef.current = id => { if (checkpoint !== null) deleted.add(id); };
    return () => {
      stopped = true;
      offStatus();
      offOpen();
      retryRef.current = () => {};
      deletedRef.current = () => {};
    };
  }, [conversationId, viewerId, enabled, setRows]);

  return {
    needsRetry,
    retry: () => retryRef.current(),
    noteDelete: (id: string) => deletedRef.current(id),
  };
}
