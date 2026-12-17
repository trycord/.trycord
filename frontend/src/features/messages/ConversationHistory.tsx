import { useEffect, useLayoutEffect, useRef, useState, type Dispatch, type ReactNode, type SetStateAction } from 'react';
import type { DmMessage } from '../../platform/api';
import { Button } from '../../ui/primitives';

export const HISTORY_PAGE = 50;
const NEAR_LATEST = 72;

export function beforeCursor(row: DmMessage): string {
  return typeof row.seq === 'number' && row.seq > 0 ? String(row.seq) : row.id;
}

export function prependHistory(older: DmMessage[], current: DmMessage[]): DmMessage[] {
  const seen = new Set(current.map(row => row.id));
  const add = older.filter(row => {
    if (seen.has(row.id)) return false;
    seen.add(row.id);
    return true;
  });
  return [...add, ...current];
}

export function mergeInitialHistory(snapshot: DmMessage[], live: DmMessage[] | null): DmMessage[] {
  if (!live?.length) return snapshot;
  const liveById = new Map(live.map(row => [row.id, row]));
  const snapshotIds = new Set(snapshot.map(row => row.id));
  const rows = snapshot.map(row => {
    const current = liveById.get(row.id);
    return current ? { ...row, ...current, embeds: current.embeds?.length ? current.embeds : row.embeds } : row;
  });
  rows.push(...live.filter(row => !snapshotIds.has(row.id)));
  return rows.every(row => typeof row.seq === 'number' && row.seq > 0)
    ? rows.sort((a, b) => a.seq! - b.seq!) : rows;
}

function distanceFromLatest(box: HTMLDivElement) {
  return Math.max(0, box.scrollHeight - box.clientHeight - box.scrollTop);
}

type ReadingPosition = { id: string; offset: number };
const readingPositions = new Map<string, ReadingPosition>();
export const conversationPositionKey = (instance: string, viewer: string | undefined, type: 'dm' | 'channel', id: string) =>
  viewer ? JSON.stringify([instance, viewer, type, id]) : undefined;
function storeReadingPosition(key: string, box: HTMLDivElement, follows: boolean) {
  readingPositions.delete(key);
  if (follows) return;
  const viewportTop = box.getBoundingClientRect().top;
  for (const row of box.querySelectorAll<HTMLElement>('[data-chat-message]')) {
    const bounds = row.getBoundingClientRect();
    const id = row.dataset.chatMessage;
    if (id && bounds.bottom > viewportTop) {
      readingPositions.set(key, { id, offset: bounds.top - viewportTop });
      if (readingPositions.size > 48) readingPositions.delete(readingPositions.keys().next().value!);
      return;
    }
  }
}

// Both callers are keyed by conversation. Each owns one paginator and viewport,
// so a delayed history response cannot change a newly opened conversation.
export function ConversationHistory({ rows, setRows, fetchOlder, initialMayHaveMore, onFollowingChange, readingKey, children }: {
  rows: DmMessage[] | null;
  setRows: Dispatch<SetStateAction<DmMessage[] | null>>;
  fetchOlder?: (before: string) => Promise<DmMessage[]>;
  initialMayHaveMore: boolean;
  onFollowingChange?: (following: boolean) => void;
  readingKey?: string;
  children: ReactNode;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const started = useRef(false);
  const following = useRef(true);
  const loading = useRef(false);
  const mounted = useRef(false);
  const anchor = useRef<{ id: string; top: number } | null>(null);
  const [away, setAway] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [failed, setFailed] = useState(false);
  const showOlder = !!fetchOlder && !!rows?.length && initialMayHaveMore;
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);

  function measure(box: HTMLDivElement) {
    following.current = distanceFromLatest(box) <= NEAR_LATEST;
    setAway(!following.current);
    onFollowingChange?.(following.current);
    if (started.current && readingKey) storeReadingPosition(readingKey, box, following.current);
  }
  function jumpToLatest() {
    const box = scroller.current;
    if (!box) return;
    box.scrollTop = box.scrollHeight;
    measure(box);
    box.focus({ preventScroll: true });
  }
  useLayoutEffect(() => {
    const box = scroller.current;
    if (!box || !rows) return;
    if (anchor.current) {
      const current = anchor.current;
      anchor.current = null;
      const line = Array.from(box.querySelectorAll<HTMLElement>('[data-chat-message]'))
        .find(node => node.dataset.chatMessage === current.id);
      if (line) box.scrollTop += line.getBoundingClientRect().top - current.top;
    } else if (!started.current) {
      const saved = readingKey ? readingPositions.get(readingKey) : undefined;
      const line = saved && Array.from(box.querySelectorAll<HTMLElement>('[data-chat-message]'))
        .find(node => node.dataset.chatMessage === saved.id);
      if (line && saved) box.scrollTop += line.getBoundingClientRect().top - box.getBoundingClientRect().top - saved.offset;
      else box.scrollTop = box.scrollHeight;
    } else if (following.current) {
      box.scrollTop = box.scrollHeight;
    }
    started.current = true;
    measure(box);
  }, [rows, done]);

  useLayoutEffect(() => {
    const box = scroller.current;
    if (!box || typeof ResizeObserver === 'undefined') return;
    let height = box.clientHeight;
    const observer = new ResizeObserver(() => {
      if (height === box.clientHeight) return;
      height = box.clientHeight;
      // The composer can resize without changing the message collection.
      if (started.current && following.current) box.scrollTop = box.scrollHeight;
    });
    observer.observe(box);
    return () => observer.disconnect();
  }, []);

  async function loadOlder() {
    const start = rows?.[0];
    if (!start || !fetchOlder || loading.current || done) return;
    loading.current = true;
    setFailed(false);
    setBusy(true);
    try {
      const older = await fetchOlder(beforeCursor(start));
      if (!mounted.current) return;
      const box = scroller.current;
      // Measure at response time: the reader may have moved during the fetch.
      if (box) {
        const viewport = box.getBoundingClientRect();
        let partial: { id: string; top: number } | null = null;
        for (const row of box.querySelectorAll<HTMLElement>('[data-chat-message]')) {
          const id = row.dataset.chatMessage;
          if (!id) continue;
          const bounds = row.getBoundingClientRect();
          if (bounds.bottom <= viewport.top) continue;
          if (bounds.top >= viewport.bottom) break;
          const point = { id, top: bounds.top };
          partial ??= point;
          // Prefer the first fully visible row: prepending into its author
          // group can change the first historical row's header and spacing.
          if (bounds.top >= viewport.top && bounds.bottom <= viewport.bottom) {
            partial = point;
            break;
          }
        }
        anchor.current = partial;
      }
      setDone(older.length < HISTORY_PAGE || older.every(row => row.id === start.id));
      setRows(current => current ? prependHistory(older, current) : current);
    } catch {
      if (mounted.current) setFailed(true);
    } finally {
      loading.current = false;
      if (mounted.current) setBusy(false);
    }
  }

  return <section className="tb-convo-history" aria-label="Conversation history">
    <div className="tb-convo-scroll" ref={scroller} tabIndex={0} onScroll={event => measure(event.currentTarget)}>
      {showOlder ? <div className="tb-history-earlier">
        {done ? <span className="tb-muted">Start of conversation</span> : <Button tone="quiet"
          onClick={() => void loadOlder()} aria-disabled={busy}>{busy ? 'Loading earlier messages…' : failed ? 'Retry earlier messages' : 'Load earlier messages'}</Button>}
        {failed ? <span className="tb-muted" role="status">Earlier messages couldn’t load.</span> : null}
      </div> : null}
      {children}
    </div>
    {away ? <Button tone="quiet" className="tb-jump-latest" onClick={jumpToLatest}>↓ Back to latest</Button> : null}
  </section>;
}
