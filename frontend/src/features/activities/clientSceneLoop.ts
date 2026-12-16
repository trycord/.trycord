export type SceneFrame = { width: number; height: number; elapsedMs: number | null };

// Browser presentation only. The caller owns simulation and decides whether
// motion needs another frame. Idle scenes wake only on invalidation.
export function startClientSceneLoop(surface: HTMLElement, draw: (frame: SceneFrame) => boolean, clearInput: () => void) {
  const doc = surface.ownerDocument, win = doc.defaultView;
  if (!win) return { invalidate() {}, dispose() {} };
  const host = win;
  let pending: number | null = null, previous: number | null = null, disposed = false;

  function invalidate() {
    if (!disposed && !doc.hidden && pending === null) pending = host.requestAnimationFrame(render);
  }
  function render(now: number) {
    pending = null;
    if (disposed || doc.hidden) { previous = null; return; }
    const { clientWidth: width, clientHeight: height } = surface;
    if (width <= 1 || height <= 1) { previous = null; return; }
    const elapsedMs = previous === null ? null : Math.max(0, now - previous);
    previous = now;
    if (draw({ width, height, elapsedMs })) invalidate();
    else previous = null;
  }
  function reset() { previous = null; clearInput(); }
  function cancel() {
    if (pending !== null) host.cancelAnimationFrame(pending);
    pending = null;
  }
  function visibility() {
    reset();
    if (doc.hidden) cancel();
    else invalidate();
  }
  const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(invalidate) : null;
  observer?.observe(surface);
  host.addEventListener('resize', invalidate);
  host.addEventListener('blur', reset);
  doc.addEventListener('visibilitychange', visibility);
  invalidate();
  return {
    invalidate,
    dispose() {
      disposed = true;
      cancel();
      observer?.disconnect();
      host.removeEventListener('resize', invalidate);
      host.removeEventListener('blur', reset);
      doc.removeEventListener('visibilitychange', visibility);
    },
  };
}
