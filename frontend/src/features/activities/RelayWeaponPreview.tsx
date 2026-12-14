import { useEffect, useId, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { taggerName, type Tagger } from './relayModels';
import { drawRelayWeaponPreview } from './relayWeaponPreviewRenderer';
import './relay-weapon-preview.css';

const BASE = { yaw: -.45, pitch: .16 };
const TURN = Math.PI * 2;
const wrap = (yaw: number) => ((yaw + Math.PI) % TURN + TURN) % TURN - Math.PI;

export default function RelayWeaponPreview({ id, frost = false }: { id: Tagger; frost?: boolean }) {
  const hint = useId();
  const canvas = useRef<HTMLCanvasElement>(null);
  const [pose, setPose] = useState(BASE);
  const [available, setAvailable] = useState(true);
  const drag = useRef<{ id: number; x: number; y: number } | null>(null);
  const [tracking, setTracking] = useState(false);
  const [bounds, setBounds] = useState({ width: 0, height: 0 });

  useEffect(() => {
    const node = canvas.current;
    if (!node) return;
    function resize() {
      if (!node) return;
      const rect = node.getBoundingClientRect();
      const ratio = Math.min(1.5, window.devicePixelRatio || 1);
      const width = Math.min(840, Math.round(rect.width * ratio));
      const height = Math.min(450, Math.round(rect.height * ratio));
      setBounds(last => last.width === width && last.height === height ? last : { width, height });
    }
    resize();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(resize);
    observer?.observe(node);
    window.addEventListener('resize', resize);
    return () => { observer?.disconnect(); window.removeEventListener('resize', resize); };
  }, []);

  useEffect(() => {
    const node = canvas.current;
    if (!node || !bounds.width || !bounds.height) return;
    const frame = requestAnimationFrame(() => {
      try {
        const context = node.getContext('2d');
        if (!context) { setAvailable(false); return; }
        drawRelayWeaponPreview(context, id, bounds.width, bounds.height, pose, frost);
      } catch {
        setAvailable(false);
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [bounds, frost, id, pose]);

  function turn(dx: number, dy = 0) {
    setPose(old => ({ yaw: wrap(old.yaw + dx), pitch: Math.max(-.62, Math.min(.62, old.pitch + dy)) }));
  }
  function keys(event: KeyboardEvent) {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const input = {
      ArrowLeft: [-.15, 0], ArrowRight: [.15, 0], ArrowUp: [0, -.13], ArrowDown: [0, .13],
    } as Record<string, [number, number] | undefined>;
    const step = input[event.key];
    if (step) { event.preventDefault(); turn(...step); }
    else if (event.key === 'Home') { event.preventDefault(); setPose(BASE); }
  }
  function begin(event: PointerEvent<HTMLCanvasElement>) {
    if (!available || drag.current || event.button !== 0 || !event.isPrimary) return;
    event.currentTarget.focus({ preventScroll: true });
    event.currentTarget.setPointerCapture?.(event.pointerId);
    drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
    setTracking(true);
  }
  function move(event: PointerEvent<HTMLCanvasElement>) {
    const point = drag.current;
    if (!point || event.pointerId !== point.id) return;
    const dx = event.clientX - point.x;
    const dy = event.clientY - point.y;
    point.x = event.clientX;
    point.y = event.clientY;
    if (dx || dy) turn(dx * .009, dy * .007);
  }
  function end(event: PointerEvent<HTMLCanvasElement>) {
    if (event.pointerId !== drag.current?.id) return;
    drag.current = null;
    setTracking(false);
  }

  return <section className="tc-relay-weapon-preview" aria-label="Weapon preview">
    <div className="tc-relay-weapon-stage" data-dragging={tracking || undefined} data-available={available}>
      <canvas ref={canvas} width={bounds.width || 1} height={bounds.height || 1} role="img"
        aria-label={taggerName[id] + ' interactive 3D preview'} aria-describedby={hint}
        tabIndex={available ? 0 : -1} hidden={!available} onKeyDown={keys}
        onPointerDown={begin} onPointerMove={move} onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end} />
      {!available ? <p role="status">This browser couldn’t display the preview.</p> : null}
    </div>
    {available ? <>
      <p className="tc-relay-preview-hint" id={hint}>Drag or use the arrow keys to rotate. Press Home to reset the view.</p>
      <div className="tc-relay-preview-actions">
        <button type="button" className="ui-button ui-button--quiet" onClick={() => turn(-.25)}>Rotate left</button>
        <button type="button" className="ui-button ui-button--quiet" onClick={() => turn(.25)}>Rotate right</button>
        <button type="button" className="ui-button ui-button--quiet" onClick={() => setPose(BASE)}>Reset view</button>
      </div>
    </> : null}
  </section>;
}
