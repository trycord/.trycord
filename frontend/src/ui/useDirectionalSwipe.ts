import { useRef, useState, type PointerEvent } from 'react';

export type SwipeDirection = 'left' | 'right' | 'up' | 'down';

const START = 10;
const COMMIT = 60;

// Decide once, before taking capture. A scroll or an opposite-direction swipe
// can never become an app action mid-gesture.
export function swipeAxis(direction: SwipeDirection, dx: number, dy: number): [number, number] {
  switch (direction) {
    case 'left': return [-dx, Math.abs(dy)];
    case 'right': return [dx, Math.abs(dy)];
    case 'up': return [-dy, Math.abs(dx)];
    case 'down': return [dy, Math.abs(dx)];
  }
}

export function useDirectionalSwipe(direction: SwipeDirection, action?: () => void, ignoreInteractive = false) {
  const track = useRef<{ id: number; x: number; y: number; time: number; active: boolean } | null>(null);
  const [offset, setOffset] = useState(0);

  function cancel(event: PointerEvent<HTMLElement>) {
    if (track.current?.id !== event.pointerId) return;
    track.current = null;
    setOffset(0);
  }

  return {
    offset,
    handlers: {
      onPointerDown(event: PointerEvent<HTMLElement>) {
        if (!event.isPrimary) {
          track.current = null;
          setOffset(0);
          return;
        }
        if (!action || event.pointerType !== 'touch' || !window.matchMedia('(max-width: 900px)').matches) return;
        if (ignoreInteractive && (event.target as Element).closest('a,button,input,textarea,select,summary,[contenteditable],[role="button"],video,audio,pre')) return;
        if (ignoreInteractive && window.getSelection()?.isCollapsed === false) return;
        track.current = { id: event.pointerId, x: event.clientX, y: event.clientY, time: event.timeStamp, active: false };
      },
      onPointerMove(event: PointerEvent<HTMLElement>) {
        const sample = track.current;
        if (!sample || sample.id !== event.pointerId) return;
        const [distance, cross] = swipeAxis(direction, event.clientX - sample.x, event.clientY - sample.y);
        if (!sample.active) {
          if ((cross >= START && cross >= distance) || distance < -START || event.timeStamp - sample.time > 450) {
            cancel(event);
            return;
          }
          if (distance < START || distance < cross * 1.4) return;
          sample.active = true;
          event.currentTarget.setPointerCapture?.(event.pointerId);
        }
        setOffset(Math.round(Math.min(Math.max(0, distance), COMMIT + 18)));
      },
      onPointerUp(event: PointerEvent<HTMLElement>) {
        const sample = track.current;
        if (!sample || sample.id !== event.pointerId) return;
        const [distance, cross] = swipeAxis(direction, event.clientX - sample.x, event.clientY - sample.y);
        cancel(event);
        if (sample.active && distance >= COMMIT && distance > cross * 1.2) action?.();
      },
      onPointerCancel: cancel,
      onLostPointerCapture(event: PointerEvent<HTMLElement>) {
        if (event.target === event.currentTarget) cancel(event);
      },
    },
  };
}
