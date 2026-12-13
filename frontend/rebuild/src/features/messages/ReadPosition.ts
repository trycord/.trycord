import { useEffect, useRef, useState } from 'react';

// Only update server state while the timeline is visible, the reader is at
// the latest messages, and the window is foregrounded. Coalesce bursts rather
// than treating every realtime frame as a separate read.
export function useReadPosition(key: string | null, enabled: boolean, mark: () => Promise<unknown>) {
  const [following, setFollowing] = useState(false);
  const markRef = useRef(mark);
  const saved = useRef<string | null>(null);
  const inflight = useRef(false);
  useEffect(() => { markRef.current = mark; }, [mark]);

  useEffect(() => {
    if (!key || !enabled || !following) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const visible = () => document.visibilityState === 'visible' && document.hasFocus();
    const update = () => {
      if (timer) clearTimeout(timer);
      if (!visible() || saved.current === key || !active) return;
      timer = setTimeout(() => {
        if (!active || !visible() || saved.current === key) return;
        if (inflight.current) { update(); return; }
        inflight.current = true;
        void markRef.current().then(() => { saved.current = key; })
          .catch(() => { /* retry on next focus, scroll, or incoming message */ })
          .finally(() => { inflight.current = false; });
      }, 1100);
    };
    update();
    document.addEventListener('visibilitychange', update);
    window.addEventListener('focus', update);
    return () => {
      active = false;
      if (timer) clearTimeout(timer);
      document.removeEventListener('visibilitychange', update);
      window.removeEventListener('focus', update);
    };
  }, [key, enabled, following]);

  return setFollowing;
}
