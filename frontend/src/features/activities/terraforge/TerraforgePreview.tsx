import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent } from 'react';
import { AetherGameStage } from '../AetherGameStage';
import { ActivityNativeDisplayButton } from '../ActivityViewport';
import { BLOCK } from '../../../../../backend/src/services/activities/voxels/chunks.mjs';
import type { VoxelPoint } from '../../../../../backend/src/services/activities/voxels/query.mjs';
import { openTerraforgeScene, type TerraforgeScene } from './scene';
import { BRICK, ITEMS, ITEM_IDS, TerraforgeWorld, parseSave, type BlockItem } from './world';
import './terraforge.css';

const DIRECTIONS: Record<string, [number, number]> = {
  arrowup: [0, 1], w: [0, 1], arrowdown: [0, -1], s: [0, -1],
  arrowleft: [-1, 0], a: [-1, 0], arrowright: [1, 0], d: [1, 0],
};
function loadWorld(key: string) {
  try {
    const raw = localStorage.getItem(key);
    return { world: new TerraforgeWorld(raw ? parseSave(raw) : undefined), saveAllowed: true,
      saved: raw ? 'Local save restored.' : 'Edits are saved on this browser.' };
  } catch {
    // Don't erase an unreadable save or pretend a temporary session is persistent.
    return { world: new TerraforgeWorld(), saveAllowed: false,
      saved: 'Local save unavailable. Changes in this session won’t be saved.' };
  }
}

export default function TerraforgePreview({ storageScope, onExit }: { storageScope: string; onExit: () => void }) {
  const key = 'trycord:terraforge:local-v1:' + storageScope;
  const [initial] = useState(() => loadWorld(key));
  const { world } = initial;
  const mount = useRef<HTMLDivElement>(null);
  const scene = useRef<TerraforgeScene | null>(null);
  const [status, notice] = useState('Mine two stone blocks to make your first forge brick.');
  const [saveState, setSaveState] = useState(initial.saved);
  const [, refreshInventory] = useState(0);
  const [sector, setSector] = useState<[number, number]>([0, 0]);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');
  const [menu, setMenu] = useState(false);
  const [tool, setTool] = useState<'mine' | 'place'>('mine');
  const [item, setItem] = useState<BlockItem>(BRICK);
  const drag = useRef<{ id: number; x: number; y: number } | null>(null);
  const lastTouch = useRef<{ button: HTMLButtonElement; at: number } | null>(null);
  const menuButton = useRef<HTMLButtonElement>(null);
  const resumeButton = useRef<HTMLButtonElement>(null);
  const openingMenu = useRef(false);

  useEffect(() => {
    const surface = mount.current;
    if (!surface) return;
    const abort = new AbortController();
    const onError = (reason: unknown) => {
      if (!abort.signal.aborted) setError(reason instanceof Error ? reason.message : 'The 3D viewport stopped.');
    };
    void openTerraforgeScene(surface, world, abort.signal, onError, setSector).then(async next => {
      if (abort.signal.aborted) { next.dispose(); return; }
      scene.current = next;
      await next.ready;
      if (!abort.signal.aborted) { next.highlight(); setReady(true); }
    }).catch(onError);
    return () => {
      abort.abort();
      scene.current?.dispose();
      scene.current = null;
    };
  }, [world]);

  useEffect(() => {
    scene.current?.setPaused(!ready || !!error || menu);
    if ((menu || error) && document.pointerLockElement === mount.current) document.exitPointerLock();
  }, [ready, error, menu]);

  useEffect(() => {
    const release = (event: globalThis.KeyboardEvent) => scene.current?.release(event.key.toLowerCase());
    const clear = () => { scene.current?.releaseAll(); drag.current = null; };
    window.addEventListener('keyup', release);
    window.addEventListener('blur', clear);
    document.addEventListener('pointerlockchange', clear);
    const surface = mount.current;
    return () => {
      window.removeEventListener('keyup', release);
      window.removeEventListener('blur', clear);
      document.removeEventListener('pointerlockchange', clear);
      if (surface && document.pointerLockElement === surface) document.exitPointerLock();
    };
  }, []);

  useEffect(() => {
    if (menu) { openingMenu.current = true; resumeButton.current?.focus(); }
    else if (openingMenu.current) { openingMenu.current = false; menuButton.current?.focus(); }
  }, [menu]);

  function persist() {
    refreshInventory(revision => revision + 1);
    if (!initial.saveAllowed) return;
    try {
      localStorage.setItem(key, world.serialize());
      setSaveState('Saved on this browser.');
    } catch { setSaveState('Save failed. Keep this tab open to retain your changes.'); }
  }

  function apply(action: 'mine' | 'place') {
    if (!scene.current || !ready || error || menu) return;
    const hit = scene.current.capture();
    if (hit.status === 'unloaded') { notice('Move closer to that sector.'); return; }
    if (hit.status !== 'hit') { notice('Aim at a solid surface.'); return; }
    if (action === 'place' && !hit.normal) { notice('Aim at the face of a block.'); return; }
    const position: VoxelPoint = action === 'mine' ? hit.cell : [
      hit.cell[0] + hit.normal![0], hit.cell[1] + hit.normal![1], hit.cell[2] + hit.normal![2],
    ];
    if (action === 'place' && scene.current.intersectsPlayer(position)) { notice('Move back before placing there.'); return; }
    const change = action === 'mine' ? world.mine(position) : world.place(position, item);
    notice(change.message);
    if (change.remesh) {
      // The logical block edits are immediate. Chunk jobs are revision-safe.
      scene.current.remesh(change.remesh);
      scene.current.highlight();
      persist();
    }
  }

  function handleKeys(event: KeyboardEvent<HTMLDivElement>) {
    if (event.altKey || event.ctrlKey || event.metaKey || event.defaultPrevented || !ready || menu || error) return;
    const code = event.key.toLowerCase(), direction = DIRECTIONS[code];
    if (direction) { event.preventDefault(); scene.current?.press(code, direction); }
    else if (['q', 'e', 'pageup', 'pagedown'].includes(code)) {
      event.preventDefault();
      scene.current?.look(code === 'q' ? -.12 : code === 'e' ? .12 : 0,
        code === 'pageup' ? .14 : code === 'pagedown' ? -.14 : 0);
    } else if (code === ' ' && !(event.target instanceof HTMLButtonElement)) {
      event.preventDefault();
      if (!event.repeat) scene.current?.jump();
    } else if (code === 'f' && !event.repeat) { event.preventDefault(); apply(tool); }
  }

  function pointerDown(event: PointerEvent<HTMLDivElement>) {
    if (!ready || menu || error) return;
    const surface = event.currentTarget;
    surface.focus({ preventScroll: true });
    if (document.pointerLockElement === surface) {
      if (event.button === 0) apply('mine');
      else if (event.button === 2) apply('place');
      return;
    }
    if (event.button !== 0 || drag.current) return;
    drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
    if (surface.setPointerCapture) surface.setPointerCapture(event.pointerId);
    if (event.pointerType === 'mouse') {
      try { void Promise.resolve(surface.requestPointerLock?.()).catch(() => undefined); } catch { /* Drag remains available. */ }
    }
  }

  function pointerMove(event: PointerEvent<HTMLDivElement>) {
    if (!ready || menu || error) return;
    if (document.pointerLockElement === event.currentTarget) {
      scene.current?.look(event.movementX * .0025, -event.movementY * .0025);
    } else if (drag.current?.id === event.pointerId) {
      const current = drag.current;
      scene.current?.look((event.clientX - current.x) * .007, (current.y - event.clientY) * .007);
      current.x = event.clientX;
      current.y = event.clientY;
    }
  }

  function stopLook(event: PointerEvent<HTMLDivElement>) {
    if (drag.current?.id === event.pointerId) drag.current = null;
  }

  function touchMove(event: PointerEvent<HTMLButtonElement>, side: number, forward: number) {
    if (!ready || menu || error) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    scene.current?.press('button:' + event.pointerId, [side, forward]);
  }
  function stopMove(event: PointerEvent<HTMLButtonElement>) {
    scene.current?.release('button:' + event.pointerId);
  }

  // Handle a completed finger tap without relying on a synthetic mouse click
  // after a look drag. Keyboard/assistive clicks still use native activation.
  function activate(action: () => void) {
    return {
      onPointerUp: (event: PointerEvent<HTMLButtonElement>) => {
        if (event.pointerType !== 'touch' || event.currentTarget.disabled) return;
        const button = event.currentTarget;
        if (!button.contains(document.elementFromPoint(event.clientX, event.clientY))) return;
        lastTouch.current = { button, at: performance.now() };
        action();
      },
      onClick: (event: MouseEvent<HTMLButtonElement>) => {
        const previous = lastTouch.current;
        if (event.detail && previous?.button === event.currentTarget && performance.now() - previous.at < 750) return;
        action();
      },
    };
  }

  const recipeReady = world.count(BLOCK.STONE) >= 2 && !error && ready;
  return <div className="tf-viewport" onKeyDown={handleKeys}>
    <AetherGameStage title="Terraforge" className="tf-stage"
      onEscape={() => { if (ready && !error) setMenu(open => !open); else onExit(); }}
      scene={<div className="tf-ground" ref={mount} tabIndex={0} aria-label="First-person view"
        onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={stopLook}
        onPointerCancel={stopLook} onLostPointerCapture={stopLook}
        onContextMenu={event => event.preventDefault()} />}
      hud={<>
        <header className="tf-header">
          <div className="tf-identity"><strong>TERRAFORGE</strong><span>EMBER BASIN · LOCAL PREVIEW</span><span className="tf-sector">Sector {sector[0]} / {sector[1]}</span></div>
          <button type="button" ref={menuButton} {...activate(() => setMenu(true))}>Menu</button>
        </header>
        <span className="tf-reticle" aria-hidden="true">+</span>
        <aside className="tf-guide">
          <span>FIELD NOTES</span>
          <strong>Work the basin</strong>
          <p>Expose stone, fire a forge brick, then build it back into the world.</p>
          <small>WASD to walk · Space to jump · click to look · left click to mine · right click to place · F to use selected tool</small>
        </aside>
        <nav className="tf-nav" aria-label="Movement controls">
          {([
            ['Move forward', '↑', 0, 1], ['Move left', '←', -1, 0],
            ['Move backward', '↓', 0, -1], ['Move right', '→', 1, 0],
          ] as const).map(([label, icon, x, z]) => <button key={label} type="button" aria-label={label}
            onPointerDown={event => touchMove(event, x, z)} onPointerUp={stopMove}
            onPointerCancel={stopMove} onLostPointerCapture={stopMove}>{icon}</button>)}
          <button type="button" className="tf-jump" {...activate(() => scene.current?.jump())}>Jump</button>
        </nav>
        <section className="tf-tools" aria-label="Inventory and tools">
          <p className="tf-status" role="status">{status}</p>
          <div className="tf-items" aria-label="Placeable blocks">
            {ITEM_IDS.map(id => <button key={id} type="button" aria-pressed={item === id}
              aria-label={ITEMS[id].name + ': ' + world.count(id)} {...activate(() => { setItem(id); setTool('place'); })}>
              <span className="tf-swatch" style={{ backgroundColor: '#' + ITEMS[id].color.toString(16).padStart(6, '0') }}/>
              <span>{ITEMS[id].name}</span><b data-count={id}>{world.count(id)}</b>
            </button>)}
          </div>
          <div className="tf-actions">
            <button type="button" aria-pressed={tool === 'mine'} {...activate(() => setTool('mine'))}>Mine mode</button>
            <button type="button" aria-pressed={tool === 'place'} {...activate(() => setTool('place'))}>Place mode</button>
            <button type="button" {...activate(() => apply(tool))}>Use center aim</button>
            <button type="button" disabled={!recipeReady} {...activate(() => {
              if (world.craft()) {
                setItem(BRICK); setTool('place');
                notice('Crafted a forge brick from two stone blocks.');
                persist();
              } else notice('Need two stone blocks and space for a forge brick.');
            })}>Craft brick · 2 stone</button>
          </div>
          <p className="tf-save">{saveState}</p>
        </section>
      </>}
      screen={error ? <div className="tf-menu"><h1>Terrain unavailable</h1><p role="alert">{error}</p>
        <button type="button" {...activate(onExit)}>Exit Terraforge</button></div>
        : !ready ? <div className="tf-menu"><h1>Ember Basin</h1><p role="status">Meshing the basin…</p>
          <button type="button" {...activate(onExit)}>Exit Terraforge</button></div>
          : menu ? <div className="tf-menu"><span>LOCAL WORLD</span><h1>Ember Basin</h1>
            <p>{saveState} There’s no multiplayer or shared save in this preview.</p>
            <button type="button" ref={resumeButton} {...activate(() => setMenu(false))}>Back to the basin</button>
            <ActivityNativeDisplayButton />
            <button type="button" {...activate(onExit)}>Exit Terraforge</button></div> : null}
    />
  </div>;
}
