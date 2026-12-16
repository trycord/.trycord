// @vitest-environment jsdom
import { afterEach, expect, test, vi } from 'vitest';
import { startClientSceneLoop } from '../../src/features/activities/clientSceneLoop';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function fixture(initialWidth = 640) {
  let hidden = false, width = initialWidth, id = 0;
  let resized = () => {};
  const frames = new Map<number, FrameRequestCallback>();
  const disconnect = vi.fn();
  vi.spyOn(document, 'hidden', 'get').mockImplementation(() => hidden);
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation(cb => { frames.set(++id, cb); return id; });
  vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(frame => { frames.delete(frame); });
  vi.stubGlobal('ResizeObserver', class {
    constructor(cb: () => void) { resized = cb; }
    observe() {}
    disconnect() { disconnect(); }
  });
  const canvas = document.createElement('canvas');
  Object.defineProperties(canvas, { clientWidth: { get: () => width }, clientHeight: { value: 360 } });
  return { canvas, frames, disconnect,
    resize(next: number) { width = next; resized(); },
    visible(next: boolean) { hidden = !next; document.dispatchEvent(new Event('visibilitychange')); },
    next(ms: number) { const scheduled = [...frames.values()]; frames.clear(); scheduled.forEach(cb => cb(ms)); },
  };
}

test('invalidations coalesce, idle stops, and resize wakes a zero-sized scene', () => {
  const ui = fixture(0), draw = vi.fn(() => false);
  const loop = startClientSceneLoop(ui.canvas, draw, vi.fn());
  try {
    loop.invalidate(); loop.invalidate();
    expect(ui.frames.size).toBe(1);
    ui.next(16);
    expect(draw).not.toHaveBeenCalled();
    ui.resize(320); ui.resize(640);
    expect(ui.frames.size).toBe(1);
    ui.next(32);
    expect(draw).toHaveBeenLastCalledWith({ width: 640, height: 360, elapsedMs: null });
    expect(ui.frames.size).toBe(0);
  } finally { loop.dispose(); }
  expect(ui.disconnect).toHaveBeenCalledOnce();
  ui.resize(800); window.dispatchEvent(new Event('resize')); loop.invalidate();
  expect(ui.frames.size).toBe(0);
});

test('motion schedules one next frame, hidden cancels, resume never accumulates elapsed time', () => {
  const ui = fixture(), clear = vi.fn(), draw = vi.fn(() => true);
  const loop = startClientSceneLoop(ui.canvas, draw, clear);
  try {
    ui.next(16); ui.next(32);
    expect(ui.frames.size).toBe(1);
    expect(draw).toHaveBeenLastCalledWith({ width: 640, height: 360, elapsedMs: 16 });
    ui.visible(false); loop.invalidate();
    expect(ui.frames.size).toBe(0);
    expect(clear).toHaveBeenCalledOnce();
    ui.visible(true);
    ui.next(10_032);
    expect(draw).toHaveBeenLastCalledWith({ width: 640, height: 360, elapsedMs: null });
    window.dispatchEvent(new Event('blur')); ui.next(10_048);
    expect(draw).toHaveBeenLastCalledWith({ width: 640, height: 360, elapsedMs: null });
  } finally { loop.dispose(); }
  expect(ui.frames.size).toBe(0);
});
