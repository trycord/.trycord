import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ApiError, request } from '../../platform/api';
import { backendUrl } from '../../platform/config';
import { routeHref } from '../../platform/router';
import { readToken } from '../../platform/token';
import { Button, Notice } from '../../ui/primitives';
import './music.css';

type Scope = 'channel' | 'profile';
interface Track {
  revision: string;
  filename: string;
  contentType: string;
  sizeBytes: number;
}
interface MusicState { track: Track | null; canManage: boolean }
const MAX = 2 * 1024 * 1024;
const builtIn = [
  { id: 'ember-room', title: 'Ember Room' },
  { id: 'quiet-orbit', title: 'Quiet Orbit' },
  { id: 'first-light', title: 'First Light' },
] as const;
const supported = new Set(['audio/wav', 'audio/mpeg']);
const address = (scope: Scope, owner: string) => '/api/music/' + scope + '/' + encodeURIComponent(owner);

// Only one prepared audio element per app tab. Transfer on explicit load,
// not by navigating to a profile or channel with a track.
let releaseCurrent: (() => void) | null = null;

async function privateAudio(path: string, track: Track, signal: AbortSignal) {
  const instance = backendUrl().replace(/\/+$/, '');
  const token = readToken(instance);
  if (!token) throw new Error('Sign in before loading music.');
  const response = await fetch(instance + path + '/audio/' + encodeURIComponent(track.revision), {
    headers: { Authorization: 'Bearer ' + token, Accept: track.contentType },
    credentials: 'omit', cache: 'no-store', redirect: 'error', signal,
  });
  const mime = response.headers.get('Content-Type')?.split(';')[0]?.trim();
  const length = response.headers.get('Content-Length');
  if (!response.ok || !mime || mime !== track.contentType || !supported.has(mime) ||
    !Number.isSafeInteger(track.sizeBytes) || track.sizeBytes < 1 || track.sizeBytes > MAX ||
    (length !== null && Number(length) !== track.sizeBytes) || !response.body) {
    await response.body?.cancel().catch(() => {});
    throw new Error('This track is unavailable. Reopen this page to refresh its details.');
  }
  const reader = response.body.getReader();
  const chunks: BlobPart[] = [];
  let size = 0;
  try {
    for (;;) {
      const part = await reader.read();
      if (part.done) break;
      size += part.value.byteLength;
      if (size > track.sizeBytes || size > MAX) {
        await reader.cancel();
        throw new Error('The instance returned more audio than expected.');
      }
      chunks.push(part.value.slice().buffer);
    }
  } finally { reader.releaseLock(); }
  if (size !== track.sizeBytes) throw new Error('The track did not finish loading.');
  return new Blob(chunks, { type: mime });
}

function readable(error: unknown) {
  return error instanceof ApiError
    ? error.status >= 400 && error.status < 500 ? 'The instance declined the music request. Check access, file type and the upload limit.' : 'The instance did not complete the music request.'
    : error instanceof Error ? error.message : 'Music could not be loaded.';
}

export function Music({ scope, owner, compact = false, manage = false }: {
  scope: Scope; owner: string; compact?: boolean; manage?: boolean;
}) {
  const path = address(scope, owner);
  const [data, setData] = useState<MusicState | null>(null);
  const [source, setSource] = useState<string | null>(null);
  const [preset, setPreset] = useState('');
  const [selected, setSelected] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [muted, setMuted] = useState(false);
  const [error, setError] = useState('');
  const [confirmRemoval, setConfirmRemoval] = useState(false);
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState({ left: 8, top: 8 });
  const control = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const panelId = useId();
  const player = useRef<HTMLAudioElement>(null);
  // React detaches refs before passive route cleanup. Keep the last media
  // element until release explicitly pauses it, even after its DOM removal.
  const rememberPlayer = useCallback((element: HTMLAudioElement | null) => {
    if (element) player.current = element;
  }, []);
  const sourceRef = useRef<string | null>(null);
  const pending = useRef<AbortController | null>(null);
  const savePending = useRef<AbortController | null>(null);
  const chooser = useRef<HTMLInputElement>(null);
  const active = useRef(true);

  const release = useCallback((update: boolean) => {
    pending.current?.abort();
    pending.current = null;
    const node = player.current;
    if (node) { node.pause(); node.removeAttribute('src'); }
    player.current = null;
    if (sourceRef.current) URL.revokeObjectURL(sourceRef.current);
    sourceRef.current = null;
    if (update) { setSource(null); setLoading(false); setMuted(false); }
  }, []);
  const stop = useCallback(() => {
    if (releaseCurrent === stop) releaseCurrent = null;
    release(true);
  }, [release]);

  useEffect(() => {
    active.current = true;
    const ctrl = new AbortController();
    setData(null);
    setError('');
    void request<MusicState>('GET', path, { signal: ctrl.signal }).then(value => {
      if (!ctrl.signal.aborted) setData(value);
    }).catch(() => { /* An inaccessible profile or channel never exposes its track. */ });
    return () => {
      active.current = false;
      ctrl.abort();
      savePending.current?.abort();
      if (releaseCurrent === stop) releaseCurrent = null;
      release(false);
    };
  }, [path, release, stop]);

  useEffect(() => {
    if (!compact || !open) return;
    function anchor() {
      const trigger = control.current?.getBoundingClientRect();
      if (!trigger) return;
      const width = Math.min(304, window.innerWidth - 24);
      const left = Math.max(12, Math.min(window.innerWidth - width - 12, trigger.right - width));
      const top = Math.min(trigger.bottom + 6, Math.max(12, window.innerHeight - 170));
      setPosition({ left, top });
    }
    function key(event: KeyboardEvent) {
      if (event.key === 'Escape') { setOpen(false); control.current?.focus(); }
    }
    function outside(event: PointerEvent) {
      if (event.target instanceof Node && !menu.current?.contains(event.target)
        && !control.current?.contains(event.target)) setOpen(false);
    }
    anchor();
    window.addEventListener('resize', anchor);
    document.addEventListener('keydown', key);
    document.addEventListener('pointerdown', outside);
    return () => {
      window.removeEventListener('resize', anchor);
      document.removeEventListener('keydown', key);
      document.removeEventListener('pointerdown', outside);
    };
  }, [compact, open]);

  async function load() {
    const track = data?.track;
    if (!track || loading || source) return;
    if (releaseCurrent && releaseCurrent !== stop) releaseCurrent();
    releaseCurrent = stop;
    const ctrl = new AbortController();
    pending.current = ctrl;
    setError('');
    setLoading(true);
    try {
      const blob = await privateAudio(path, track, ctrl.signal);
      if (ctrl.signal.aborted || pending.current !== ctrl) return;
      const url = URL.createObjectURL(blob);
      sourceRef.current = url;
      setSource(url);
    } catch (failure) {
      if (!ctrl.signal.aborted) setError(readable(failure));
    } finally {
      if (pending.current === ctrl) {
        pending.current = null;
        setLoading(false);
      }
    }
  }

  async function save(remove: boolean) {
    const choice = builtIn.find(value => value.id === preset);
    if (!data?.canManage || !manage || saving || (!remove && !selected && !choice)) return;
    const ctrl = new AbortController();
    savePending.current = ctrl;
    setSaving(true);
    setError('');
    try {
      const body = remove ? undefined : new FormData();
      if (body && choice) {
        const response = await fetch(routeHref('/assets/music/' + choice.id + '.mp3'), {
          signal: ctrl.signal, credentials: 'same-origin', redirect: 'error',
        });
        if (!response.ok) throw new Error('The bundled track is unavailable.');
        const bytes = await response.blob();
        if (!bytes.size || bytes.size > MAX) throw new Error('The bundled track is unavailable.');
        body.append('file', bytes, choice.title + '.mp3');
      } else if (body && selected) body.append('file', selected);
      const next = await request<MusicState>(remove ? 'DELETE' : 'PUT', path, { body, signal: ctrl.signal, timeoutMs: 30_000 });
      if (!active.current || ctrl.signal.aborted) return;
      stop();
      setData(remove ? { track: null, canManage: true } : next);
      if (chooser.current) chooser.current.value = '';
      setSelected(null);
      setPreset('');
      setConfirmRemoval(false);
    } catch (failure) {
      if (!ctrl.signal.aborted) setError(readable(failure));
    } finally {
      if (savePending.current === ctrl) savePending.current = null;
      if (!ctrl.signal.aborted) setSaving(false);
    }
  }

  if (!data || (!data.track && !(manage && data.canManage))) return null;
  const panel = <div className={'tb-music-panel' + (compact ? ' tb-music-popover' : '')}
    id={panelId} ref={menu} tabIndex={compact ? -1 : undefined} hidden={compact && !open} style={compact ? position : undefined}>
    <strong>{data.track?.filename || 'No track selected'}</strong>
    <p>Off by default for everyone. Loading a track does not play it.</p>
    {data.track && !source ? <Button tone="quiet" onClick={() => void load()} disabled={loading}>
      {loading ? 'Loading audio…' : 'Load audio'}
    </Button> : null}
    {loading ? <Button tone="quiet" onClick={stop}>Cancel loading</Button> : null}
    {source ? <>
      <audio aria-label="Background music player" ref={rememberPlayer} src={source} controls preload="metadata" loop muted={muted}
        onVolumeChange={(event) => setMuted(event.currentTarget.muted)}
        onError={() => { stop(); setError('This browser could not play the track.'); }} />
      <div className="tb-music-controls">
        <Button tone="quiet" onClick={() => setMuted(value => !value)}>{muted ? 'Unmute music' : 'Mute music'}</Button>
        <Button tone="quiet" onClick={stop}>Turn music off</Button>
      </div>
    </> : null}
    {error ? <Notice tone="bad">{error}</Notice> : null}
    {manage && data.canManage ? <div className="tb-music-manage">
      <label>Bundled ambient tracks
        <select className="ui-input" value={preset} disabled={saving} onChange={event => {
          setPreset(event.currentTarget.value);
          setSelected(null);
          if (chooser.current) chooser.current.value = '';
          setError('');
        }}>
          <option value="">Choose a preset</option>
          {builtIn.map(choice => <option key={choice.id} value={choice.id}>{choice.title}</option>)}
        </select>
      </label>
      <label>Upload a track (MP3 or PCM WAV, up to 2 MB)
        <input ref={chooser} type="file" accept=".mp3,.wav,audio/mpeg,audio/wav" disabled={saving}
          onChange={event => {
            const file = event.currentTarget.files?.[0] ?? null;
            if (file) setPreset('');
            if (file && (file.size < 1 || file.size > MAX)) {
              event.currentTarget.value = '';
              setSelected(null);
              setError('Choose an audio file no larger than 2 MB.');
              return;
            }
            setError('');
            setSelected(file);
          }} />
      </label>
      <div className="tb-music-controls">
        <Button tone="quiet" disabled={(!selected && !preset) || saving} onClick={() => void save(false)}>
          {saving ? 'Saving…' : data.track ? 'Replace track' : 'Save track'}
        </Button>
        {data.track ? confirmRemoval ? <>
          <Button tone="danger" onClick={() => void save(true)} disabled={saving}>Confirm remove track</Button>
          <Button tone="quiet" onClick={() => setConfirmRemoval(false)} disabled={saving}>Keep track</Button>
        </> : <Button tone="quiet" onClick={() => setConfirmRemoval(true)} disabled={saving}>Remove track</Button> : null}
      </div>
    </div> : null}
  </div>;
  return compact ? <div className="tb-music-compact">
    <button ref={control} type="button" className="ui-button ui-button--quiet" aria-label="Background music"
      aria-controls={panelId} aria-expanded={open} onClick={(event) => {
        setOpen(!open);
        if (!open && event.detail === 0) requestAnimationFrame(() => menu.current?.focus());
      }}>Music{source ? ' · Loaded' : ''}</button>
    {createPortal(panel, document.body)}
  </div> : <section className="tb-music-section" aria-label="Background music">
    <h2>Background music</h2>{panel}
  </section>;
}
