import { useLayoutEffect, useRef, useState } from 'react';

// Measure the conversation column, not the viewport: the user's rail, channel
// list and optional member inspector all take room before the timeline does.
export function useThreadDock() {
  const host = useRef<HTMLElement>(null);
  const [fits, setFits] = useState(false);
  useLayoutEffect(() => {
    const node = host.current;
    if (!node) return;
    const measure = () => setFits(node.clientWidth >= 760);
    measure();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    observer?.observe(node);
    window.addEventListener('resize', measure);
    return () => { observer?.disconnect(); window.removeEventListener('resize', measure); };
  }, []);
  return { host, fits };
}
