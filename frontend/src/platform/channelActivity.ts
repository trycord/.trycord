import { useEffect, useState } from 'react';
import { ApiError, request } from './api';
import { notificationEvent, realtime } from './legacy';

export interface ChannelActivity {
  channelId: string;
  unread: boolean;
  mentions: number;
}
const REFRESH = 15_000;
const MIN_INTERVAL = 2_000;
const CHANGED = 'trycord:channel-activity';
const EMPTY: ReadonlyMap<string, ChannelActivity> = new Map();

export function notifyChannelActivity(serverId: string) {
  window.dispatchEvent(new CustomEvent(CHANGED, { detail: serverId }));
}

// Channels not joined to the current socket get no message frames. Poll only
// the visible sidebar and coalesce local cursor and mention invalidations.
export function useChannelActivity(serverId: string, viewerId: string | undefined, visible = true) {
  const key = JSON.stringify([serverId, viewerId]);
  const [snapshot, setSnapshot] = useState<{ key: string; signals: ReadonlyMap<string, ChannelActivity> } | null>(null);
  useEffect(() => {
    if (!viewerId || !visible) return;
    let active = true;
    let running = false;
    let dirty = false;
    let last = 0;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const controller = new AbortController();
    function schedule() {
      if (!active || document.visibilityState === 'hidden') return;
      if (running) { dirty = true; return; }
      if (timer !== null) return;
      timer = setTimeout(async () => {
        timer = null;
        if (!active || document.visibilityState === 'hidden') return;
        running = true;
        last = Date.now();
        try {
          const result = await request<{ channels: ChannelActivity[] }>('GET',
            '/api/servers/' + encodeURIComponent(serverId) + '/channels/activity', { signal: controller.signal });
          if (active) setSnapshot({ key, signals: new Map((result?.channels || []).map(row => [row.channelId, row])) });
        } catch (error) {
          if (active && error instanceof ApiError && [401, 403, 404].includes(error.status)) {
            setSnapshot({ key, signals: EMPTY });
          }
        } finally {
          running = false;
          if (dirty) { dirty = false; schedule(); }
        }
      }, Math.max(0, MIN_INTERVAL - (Date.now() - last)));
    }
    const changed = (event: Event) => { if ((event as CustomEvent).detail === serverId) schedule(); };
    const offNotification = realtime.on(notificationEvent, (event) => {
      if ((event as { notification?: { type?: string } }).notification?.type === 'mention') schedule();
    });
    const offOnline = realtime.on('open', schedule);
    const interval = setInterval(schedule, REFRESH);
    window.addEventListener(CHANGED, changed);
    window.addEventListener('focus', schedule);
    document.addEventListener('visibilitychange', schedule);
    schedule();
    return () => {
      active = false;
      controller.abort();
      if (timer !== null) clearTimeout(timer);
      clearInterval(interval);
      offNotification(); offOnline();
      window.removeEventListener(CHANGED, changed);
      window.removeEventListener('focus', schedule);
      document.removeEventListener('visibilitychange', schedule);
    };
  }, [key, serverId, viewerId, visible]);
  return snapshot?.key === key ? snapshot.signals : EMPTY;
}
