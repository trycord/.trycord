import { useEffect, useRef, type KeyboardEvent, type PointerEvent } from 'react';

export interface ContextAnchor {
  x: number;
  y: number;
  origin: HTMLElement;
}

export function keyboardContext(event: KeyboardEvent<HTMLElement>, open: (anchor: ContextAnchor) => void) {
  if (event.defaultPrevented || (event.key !== 'ContextMenu' && !(event.shiftKey && event.key === 'F10'))) return;
  event.preventDefault();
  event.stopPropagation();
  const origin = event.target instanceof HTMLElement ? event.target : event.currentTarget;
  const box = origin.getBoundingClientRect();
  open({ x: box.left, y: box.bottom, origin });
}

// Leave pointer capture and default scrolling with the browser and the
// existing swipe gesture. A moving or secondary pointer cancels a hold.
export function useContextHold(open: (anchor: ContextAnchor) => void, allow?: (target: EventTarget) => boolean) {
  const grip = useRef<(ContextAnchor & { id: number; timer?: ReturnType<typeof setTimeout>; opened: boolean }) | null>(null);
  function stop() { if (grip.current?.timer) clearTimeout(grip.current.timer); }
  useEffect(() => () => { if (grip.current?.timer) clearTimeout(grip.current.timer); }, []);
  return {
    triggered: () => !!grip.current?.opened,
    reset: () => { stop(); grip.current = null; },
    handlers: {
      onPointerDownCapture(event: PointerEvent<HTMLElement>) {
        stop();
        grip.current = null;
        if (event.pointerType !== 'touch' || !event.isPrimary || (allow && !allow(event.target))) return;
        const { currentTarget: origin, clientX: x, clientY: y, pointerId: id } = event;
        const point = { origin, x, y, id, opened: false, timer: setTimeout(() => {
          if (!origin.isConnected || (allow && window.getSelection()?.isCollapsed === false)) return;
          point.opened = true;
          open({ x, y, origin });
        }, 500) };
        grip.current = point;
      },
      onPointerMoveCapture(event: PointerEvent<HTMLElement>) {
        if (grip.current?.id === event.pointerId && Math.hypot(event.clientX - grip.current.x, event.clientY - grip.current.y) > 10) stop();
      },
      onPointerUpCapture: stop,
      onPointerCancelCapture: stop,
    },
  };
}

export const hasNativeContext = (target: EventTarget) => target instanceof Element &&
  !!target.closest('a,button,input,textarea,select,summary,[contenteditable],[role="button"],video,audio,pre');
