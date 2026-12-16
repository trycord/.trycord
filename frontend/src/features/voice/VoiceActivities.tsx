import ActivityDisplayFrame from '../activities/ActivityDisplayFrame';
import { ActivityViewport } from '../activities/ActivityViewport';
import RelayLoading from '../activities/RelayLoading';
import { lazy, Suspense, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { ApiError, request } from '../../platform/api';
import { routeHref } from '../../platform/router';
import { channelRelayPath, openRelayWindow } from '../activities/relayWindow';
import { Icon } from '../../ui/Icon';
import { Dialog } from '../../ui/overlays';
import { Button, Notice } from '../../ui/primitives';
import './voice-activities.css';

const pencils = ['ink', 'ember', 'teal', 'violet'] as const;
type Pencil = typeof pencils[number];
type Point = [number, number];
type Stroke = { id: string; color: Pencil; wide: boolean; points: Point[] };
type Board = { lease: string; version: number; count: number; strokes: Stroke[]; canUndo?: boolean };
type Change = { stroke: Stroke } | { undo: true };
const UPDATE_MS = 1400;
const MAX_POINTS = 100;
const endpoint = (id: string) => '/api/voice/channels/' + encodeURIComponent(id) + '/sketch';
function strokePath(stroke: Stroke) {
  const values = stroke.points.map(([x, y]) => x + ',' + y).join(' L');
  return 'M' + values + (stroke.points.length === 1 ? ' l.1,.1' : '');
}
function errorText(error: unknown) {
  return error instanceof Error ? error.message : 'The sketch could not be updated.';
}

const BridgeCrew=lazy(()=>import('../activities/BridgeCrew'));
const RelayWindow=lazy(()=>import('../activities/RelayWindow'));
type Capabilities = { sketch: boolean; relayPractice: boolean; relayVersus?: boolean; relayQuickPlay?: boolean; relayDefense?:boolean; bridgeMultiplayer?:boolean };

export function VoiceActivities({ serverId, channelId, joined = true, activityHost }: { serverId: string; channelId: string; joined?: boolean; activityHost?:HTMLElement|null }) {
  const [capabilities, setCapabilities] = useState<Capabilities>({ sketch: false, relayPractice: false });
  const [open, setOpen] = useState<'list'|'sketch'|'relay'|'relay-defense'|'bridge'|null>(null);
  const [blocked,setBlocked]=useState<string|null>(null);
  const api = endpoint(channelId);
  useEffect(() => {
    const controller = new AbortController();
    async function read() {
      let enabled: Capabilities;
      try {
        enabled = await request<Capabilities>('GET', '/api/voice/activities', { signal: controller.signal, cache: 'no-store' });
      } catch {
        // Instances before the activities catalogue still support the seat-checked sketch route.
        enabled = { sketch: true, relayPractice: false };
      }
      const sketch = enabled.sketch === true && joined && await request<{ enabled: boolean }>('GET', api, {
        signal: controller.signal, cache: 'no-store',
      }).then(answer => answer.enabled === true).catch(() => false);
      if (!controller.signal.aborted) setCapabilities({ sketch, relayPractice: enabled.relayPractice === true, relayVersus: enabled.relayVersus === true, relayQuickPlay:enabled.relayQuickPlay===true, relayDefense:enabled.relayDefense===true, bridgeMultiplayer:enabled.bridgeMultiplayer===true });
    }
    void read();
    return () => controller.abort();
  }, [api, joined]);
  if(open==='bridge') {
    const activity=<ActivityViewport title="Bridge">
      <Suspense fallback={<p role="status">Loading Bridge…</p>}>
        <BridgeCrew key={channelId} channelId={channelId} onClose={()=>setOpen('list')}/>
      </Suspense>
    </ActivityViewport>;
    return activityHost?createPortal(activity,activityHost):activity;
  }
  if(open==='relay'||open==='relay-defense') {
    const activity=<ActivityViewport title="Relay">
    <Suspense fallback={<RelayLoading stage="launch" />}>
      <RelayWindow mode={open==='relay-defense'?'defense':'main'} server={serverId} channel={channelId} onClose={()=>setOpen('list')}/>
    </Suspense>
    </ActivityViewport>;
    return activityHost?createPortal(activity,activityHost):activity;
  }
  if (!capabilities.sketch && !capabilities.relayPractice && !capabilities.relayVersus && !capabilities.relayQuickPlay && !capabilities.relayDefense && !capabilities.bridgeMultiplayer) return null;
  const close=()=>{setOpen(null);setBlocked(null);};
  function launch(path:string){
    if(openRelayWindow(path))close();
    else setBlocked(path);
  }
  return <>
    <Button tone="quiet" onClick={() => setOpen('list')}><Icon name="layers" size={16} /> Activities</Button>
    {open === 'list' ? <Dialog open title="Activities" onClose={close}>
      <div className="tb-stack">
        {capabilities.bridgeMultiplayer ? <Button tone="quiet" onClick={()=>setOpen('bridge')}>Open Bridge crew</Button> : null}
        {capabilities.relayDefense ? <Button tone="quiet" onClick={()=>setOpen('relay-defense')}>Open Relay Co-op</Button> : null}
        {capabilities.sketch ? <Button tone="quiet" onClick={() => setOpen('sketch')}>Sketch Together</Button> : null}
        {(capabilities.relayVersus||capabilities.relayPractice||capabilities.relayQuickPlay)?<>
          <Button tone="quiet" onClick={()=>setOpen('relay')}>Open Relay</Button>
          <details>
            <summary>Open in a separate window</summary>
            <div className="tb-stack">
              <Button tone="quiet" onClick={()=>launch(channelRelayPath(serverId,channelId,'main'))}>Pop out Relay</Button>
            </div>
          </details>
        </>:null}
        {blocked ? <p role="status">Pop-up blocked. <a href={routeHref(blocked)+'?popout=1'} target="_blank" rel="noopener noreferrer" onClick={close}>Open Relay in a new tab</a></p> : null}
      </div>
    </Dialog> : null}
    {open === 'sketch' && capabilities.sketch ? <SketchDialog api={api} onClose={close} /> : null}
  </>;
}

function SketchDialog({ api, onClose }: { api: string; onClose: () => void }) {
  const [board, setBoard] = useState<Board | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [joining, setJoining] = useState(false);
  const [changes, setChanges] = useState<Change[]>([]);
  const pending = useRef<Change[]>([]);
  const liveBoard = useRef<Board | null>(null);
  const mounted = useRef(true);
  const wake = useRef<(() => void) | null>(null);
  const [color, setColor] = useState<Pencil>('ember');
  const [wide, setWide] = useState(false);
  const [drawing, setDrawing] = useState<Stroke | null>(null);
  const draft = useRef<Stroke | null>(null);
  const pointer = useRef<number | null>(null);
  const [keyboard, setKeyboard] = useState<Point | null>(null);

  function dropLease(lease: string) {
    void request('POST', api + '/leave', { body: { lease }, timeoutMs: 3000 }).catch(() => {});
  }

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      const active = liveBoard.current;
      liveBoard.current = null;
      if (active) dropLease(active.lease);
    };
  }, [api]);

  async function join() {
    setJoining(true);
    setNotice(null);
    try {
      const answer = await request<Board>('POST', api + '/join');
      if (!mounted.current) { dropLease(answer.lease); return; }
      liveBoard.current = answer;
      setBoard(answer);
    } catch (error) {
      if (mounted.current) setNotice(errorText(error));
    } finally { if (mounted.current) setJoining(false); }
  }

  const lease = board?.lease;
  useEffect(() => {
    if (!lease) return;
    let active = true;
    let busy = false;
    let timer: ReturnType<typeof setTimeout>;
    let controller: AbortController | null = null;
    const run = async () => {
      if (!active || busy || !liveBoard.current) return;
      clearTimeout(timer);
      busy = true;
      controller = new AbortController();
      const change = pending.current[0];
      try {
        const answer = await request<Omit<Board, 'lease' | 'strokes'> & { strokes?: Stroke[] }>('POST', api + '/sync', {
          body: { lease, version: liveBoard.current.version, ...change },
          signal: controller.signal, timeoutMs: 5000,
        });
        if (!active || !liveBoard.current) return;
        const next = { ...liveBoard.current, ...answer, lease, strokes: answer.strokes ?? liveBoard.current.strokes };
        liveBoard.current = next;
        setBoard(next);
        if (change) setNotice(null);
      } catch (error) {
        if (!active) return;
        setNotice(errorText(error));
        if (error instanceof ApiError && (error.status === 401 || error.status === 404 ||
          (error.status === 403 && error.code !== 'SKETCH_DRAW_RESTRICTED'))) {
          active = false;
          const previous = liveBoard.current;
          if (previous) dropLease(previous.lease);
          liveBoard.current = null;
          pending.current = [];
          draft.current = null;
          setDrawing(null);
          setChanges([]);
          setBoard(null);
        }
      } finally {
        if (active) {
          if (change) {
            pending.current = pending.current.slice(1);
            setChanges(pending.current);
          }
          busy = false;
          timer = setTimeout(() => void run(), pending.current.length ? 0 : UPDATE_MS);
        }
      }
    };
    wake.current = () => void run();
    void run();
    return () => {
      active = false;
      clearTimeout(timer);
      controller?.abort();
      wake.current = null;
    };
  }, [api, lease]);

  function queue(change: Change) {
    if (!liveBoard.current) return;
    if (pending.current.length >= 5) { setNotice('Wait for your last lines to sync.'); return; }
    pending.current = [...pending.current, change];
    setChanges(pending.current);
    wake.current?.();
  }

  function point(event: PointerEvent<SVGSVGElement>): Point {
    const { left, top, width, height } = event.currentTarget.getBoundingClientRect();
    const bound = (x: number) => Math.round(Math.max(0, Math.min(1000, x)));
    return [bound((event.clientX - left) * 1000 / width), bound((event.clientY - top) * 1000 / height)];
  }
  function start(next: Point) {
    draft.current = { id: crypto.randomUUID(), color, wide, points: [next] };
    setDrawing(draft.current);
  }
  function add(next: Point) {
    const recent = draft.current;
    if (!recent) return;
    const last = recent.points.at(-1)!;
    if (last[0] === next[0] && last[1] === next[1]) return;
    const points = recent.points.length < MAX_POINTS ? recent.points
      : recent.points.filter((_, index) => index % 2 === 0 || index === recent.points.length - 1);
    draft.current = { ...recent, points: [...points, next] };
    setDrawing(draft.current);
  }
  function finish() {
    const stroke = draft.current;
    if (stroke) queue({ stroke });
    draft.current = null;
    setDrawing(null);
  }
  function drawWithKeyboard(event: KeyboardEvent<SVGSVGElement>) {
    if (pointer.current !== null || event.altKey || event.ctrlKey || event.metaKey) return;
    const [x, y] = keyboard || [500, 500];
    const step = event.shiftKey ? 40 : 12;
    const moves: Record<string, Point | undefined> = {
      ArrowLeft: [Math.max(0, x - step), y], ArrowRight: [Math.min(1000, x + step), y],
      ArrowUp: [x, Math.max(0, y - step)], ArrowDown: [x, Math.min(1000, y + step)],
    };
    const next = moves[event.key];
    if (next) { event.preventDefault(); setKeyboard(next); add(next); }
    else if (event.key === ' ' || event.key === 'Enter') {
      event.preventDefault();
      if (event.repeat) return;
      if (draft.current) finish();
      else start([x, y]);
    }
  }

  const committed = board?.strokes || [];
  const visible = [...committed, ...changes.flatMap(change => 'stroke' in change &&
    !committed.some(stroke => stroke.id === change.stroke.id) ? [change.stroke] : []), ...(drawing ? [drawing] : [])];
  return <Dialog open wide title="Sketch Together" description="A shared board for this voice channel. It isn’t saved after everyone leaves." onClose={onClose}>
    <ActivityDisplayFrame title="Sketch Together"><div className="tc-sketch">
      {notice ? <Notice tone="bad">{notice}</Notice> : null}
      {!board ? <><p className="tb-muted">Only people who join the activity can open the board. This instance relays the strokes; they aren’t end-to-end encrypted.</p>
        <Button type="button" disabled={joining} onClick={() => void join()}>{joining ? 'Joining…' : 'Join sketch'}</Button></> :
        <>
          <div className="tc-sketch-tools">
            <label>Ink <select className="ui-input" aria-label="Ink colour" value={color}
              onChange={event => setColor(event.currentTarget.value as Pencil)}>
              {pencils.map(value => <option key={value} value={value}>{value[0]!.toUpperCase() + value.slice(1)}</option>)}
            </select></label>
            <Button type="button" tone="quiet" aria-pressed={wide} onClick={() => setWide(!wide)}>Thick pen</Button>
            <Button type="button" tone="quiet" disabled={!board.canUndo || changes.length > 0}
              onClick={() => queue({ undo: true })}>Undo my last stroke</Button>
          </div>
          <svg className="tc-sketch-board" viewBox="0 0 1000 1000" preserveAspectRatio="none" role="application"
            aria-label="Shared drawing surface. Arrow keys move the pen. Space lifts or lowers it."
            tabIndex={0} onKeyDown={drawWithKeyboard} onBlur={() => { if (pointer.current === null && draft.current) finish(); setKeyboard(null); }}
            onPointerDown={event => {
              if (pointer.current !== null || event.button !== 0) return;
              event.preventDefault();
              pointer.current = event.pointerId;
              event.currentTarget.setPointerCapture(event.pointerId);
              setKeyboard(null);
              start(point(event));
            }}
            onPointerMove={event => { if (pointer.current === event.pointerId) add(point(event)); }}
            onPointerUp={event => {
              if (pointer.current !== event.pointerId) return;
              add(point(event)); pointer.current = null; finish();
            }}
            onLostPointerCapture={event => {
              if (pointer.current !== event.pointerId) return;
              pointer.current = null; draft.current = null; setDrawing(null);
            }}
            onPointerCancel={event => {
              if (pointer.current !== event.pointerId) return;
              pointer.current = null; draft.current = null; setDrawing(null);
            }}>
            {visible.map(stroke => <path key={stroke.id} d={strokePath(stroke)} data-ink={stroke.color}
              vectorEffect="non-scaling-stroke" strokeWidth={stroke.wide ? 5 : 2.5} />)}
            {keyboard ? <circle className="tc-sketch-cursor" cx={keyboard[0]} cy={keyboard[1]} r="12" /> : null}
          </svg>
          <div className="tc-sketch-foot"><span role="status">{board.count} drawing {board.count === 1 ? 'participant' : 'participants'}</span>
            <Button type="button" tone="quiet" onClick={onClose}>Leave sketch</Button></div>
        </>}
    </div></ActivityDisplayFrame>
  </Dialog>;
}
