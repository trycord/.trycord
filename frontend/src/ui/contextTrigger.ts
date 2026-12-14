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
  const endGuard = useRef<(() => void) | null>(null);
  function stop() { if (grip.current?.timer) clearTimeout(grip.current.timer); }
  useEffect(() => () => { if (grip.current?.timer) clearTimeout(grip.current.timer); endGuard.current?.(); }, []);
  return {
    triggered: () => !!grip.current?.opened,
    reset: () => { stop(); endGuard.current?.(); grip.current = null; },
    handlers: {
      onPointerDownCapture(event: PointerEvent<HTMLElement>) {
        stop();
        endGuard.current?.();
        grip.current = null;
        if (event.pointerType !== 'touch' || !event.isPrimary || (allow && !allow(event.target))) return;
        const { currentTarget: origin, clientX: x, clientY: y, pointerId: id } = event;
        const point = { origin, x, y, id, opened: false, timer: setTimeout(() => {
          if (!origin.isConnected || (allow && window.getSelection()?.isCollapsed === false)) return;
          point.opened = true;
          // Releasing the original hold must not click a menu item that has
          // appeared under the finger since the touch started.
          const release = (event: TouchEvent) => {
            if (!Array.from(event.changedTouches).some(touch =>
              Math.hypot(touch.clientX - x, touch.clientY - y) < 14)) return;
            if (event.type === 'touchend' && event.cancelable) event.preventDefault();
            detach();
          };
          const detach = () => {
            document.removeEventListener('touchend', release, true);
            document.removeEventListener('touchcancel', release, true);
            endGuard.current = null;
          };
          endGuard.current = detach;
          document.addEventListener('touchend', release, { capture: true, passive: false });
          document.addEventListener('touchcancel', release, true);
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
