import type { PointerEvent } from 'react';

/** Track physical sources independently; one release must not cancel another held source. */
export function createClientHeldActions<Action extends string>() {
  const sources = new Map<string | number, Action>();
  const counts = new Map<Action, number>();
  function release(source: string | number) {
    const action = sources.get(source);
    if (action === undefined) return;
    sources.delete(source);
    const count = counts.get(action)! - 1;
    if (count) counts.set(action, count);
    else counts.delete(action);
  }
  function press(source: string | number, action: Action) {
    if (sources.get(source) === action) return;
    release(source);
    sources.set(source, action);
    counts.set(action, (counts.get(action) ?? 0) + 1);
  }
  function clearMatching(predicate: (source: string | number, action: Action) => boolean) {
    for (const [source, action] of sources) if (predicate(source, action)) release(source);
  }
  return {
    press, release,
    get size() { return counts.size; },
    has: (action: Action) => counts.has(action),
    [Symbol.iterator]: () => counts.keys(),
    clear() { sources.clear(); counts.clear(); },
    clearKeyboard: () => clearMatching(source => typeof source === 'string'),
    clearPointer: () => clearMatching(source => typeof source === 'number'),
    consume: (action: Action) => clearMatching((_, current) => current === action),
    bindPointer(action: Action, onPress: () => void = () => {}) {
      const up = (event: PointerEvent<HTMLButtonElement>) => release(event.pointerId);
      return {
        onPointerDown(event: PointerEvent<HTMLButtonElement>) {
          if (event.pointerType === 'mouse' && event.button !== 0) return;
          event.preventDefault();
          try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* Leave releases uncaptured input. */ }
          press(event.pointerId, action);
          onPress();
        },
        onPointerUp: up, onPointerCancel: up, onLostPointerCapture: up,
        onPointerLeave(event: PointerEvent<HTMLButtonElement>) {
          if (!event.currentTarget.hasPointerCapture?.(event.pointerId)) up(event);
        },
      };
    },
  };
}

export type ClientHeldActions<Action extends string> = ReturnType<typeof createClientHeldActions<Action>>;
