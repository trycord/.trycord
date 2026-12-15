import { useEffect, useRef, useState } from 'react';

type Display = 'embedded' | 'expanded' | 'native';

// Like Relay, keep the same activity element mounted for both display modes.
export function useActivityFullscreen() {
  const view = useRef<HTMLElement>(null);
  const control = useRef<HTMLButtonElement>(null);
  const requesting = useRef(false);
  const [display, setDisplay] = useState<Display>('embedded');

  useEffect(() => {
    const target = view.current;
    const sync = () => setDisplay(current => document.fullscreenElement === target
      ? 'native' : current === 'native' ? 'embedded' : current);
    document.addEventListener('fullscreenchange', sync);
    return () => {
      document.removeEventListener('fullscreenchange', sync);
      if (target && document.fullscreenElement === target) void document.exitFullscreen?.().catch(() => {});
    };
  }, []);

  useEffect(() => {
    const target = view.current;
    if (display !== 'expanded' || !target) return;
    const changed: HTMLElement[] = [];
    // Make the shell behind the expanded activity unreachable by keyboard and AT.
    for (let node: HTMLElement | null = target; node?.parentElement && node !== document.body; node = node.parentElement) {
      for (const sibling of node.parentElement.children) {
        if (sibling instanceof HTMLElement && sibling !== node && !sibling.inert) {
          sibling.inert = true;
          changed.push(sibling);
        }
      }
    }
    const exitOnEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      event.stopPropagation();
      event.preventDefault();
      setDisplay('embedded');
      control.current?.focus({ preventScroll: true });
    };
    document.addEventListener('keydown', exitOnEscape, true);
    return () => {
      document.removeEventListener('keydown', exitOnEscape, true);
      changed.forEach(node => { node.inert = false; });
    };
  }, [display]);

  async function toggle() {
    const target = view.current;
    if (!target || requesting.current) return;
    if (document.fullscreenElement === target) {
      await document.exitFullscreen?.().catch(() => {});
      return;
    }
    if (display === 'expanded') {
      setDisplay('embedded');
      return;
    }
    requesting.current = true;
    try {
      if (typeof target.requestFullscreen === 'function') {
        try {
          await target.requestFullscreen();
          if (document.fullscreenElement === target) {
            setDisplay('native');
            return;
          }
        } catch { /* iOS may deny fullscreen for ordinary DOM elements. */ }
      }
      if (target.isConnected) setDisplay('expanded');
    } finally {
      requesting.current = false;
    }
  }

  return { view, control, display, toggle };
}
