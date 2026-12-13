import { useEffect, useId, useRef, useState } from 'react';
import { Button } from '../../ui/primitives';
import { nativeProgressChannel } from './instanceBridge';
import mark from '../../../assets/trycord-assets/app/favicon.svg';
import './native-launch.css';

export type NativeUpdateCommand = 'native_update_check' | 'native_update_install';
interface NativeLaunchProps {
  invoke: (command: NativeUpdateCommand, args?: Record<string, unknown>) => Promise<unknown>;
  onReady: () => void;
  mode?: 'desktop' | 'store';
}

type UpdateProgress =
  | { stage: 'preparing' | 'verifying' | 'handoff' }
  | { stage: 'downloading'; downloadedBytes: number; totalBytes: number | null };

type Phase =
  | { kind: 'checking' }
  | { kind: 'available'; version: string; automatic: boolean }
  | { kind: 'installing'; version: string; progress: UpdateProgress }
  | { kind: 'failed'; step: 'check' | 'install' }
  | { kind: 'ready'; status: 'current' | 'unconfigured' | 'store-managed' | 'installed' };

function checked(answer: unknown): Phase {
  if (typeof answer !== 'object' || answer === null || !('status' in answer)) return { kind: 'failed', step: 'check' };
  const status = answer.status;
  if (status === 'current' || status === 'unconfigured' || status === 'store-managed') return { kind: 'ready', status };
  if (status === 'available' && 'version' in answer && typeof answer.version === 'string' &&
    answer.version.trim() === answer.version && answer.version.length > 0 && answer.version.length <= 128) {
    return { kind: 'available', version: answer.version, automatic: 'automatic' in answer && answer.automatic === true };
  }
  return { kind: 'failed', step: 'check' };
}

const progressOrder = { preparing: 0, downloading: 1, verifying: 2, handoff: 3 } as const;

function progressEvent(answer: unknown): UpdateProgress | null {
  if (typeof answer !== 'object' || answer === null || !('stage' in answer)) return null;
  const { stage } = answer;
  if (stage === 'preparing' || stage === 'verifying' || stage === 'handoff') return { stage };
  if (stage !== 'downloading' || !('downloadedBytes' in answer) || typeof answer.downloadedBytes !== 'number' ||
      !Number.isSafeInteger(answer.downloadedBytes) || answer.downloadedBytes < 0) return null;
  const { downloadedBytes } = answer;
  const total = 'totalBytes' in answer ? answer.totalBytes : null;
  return { stage, downloadedBytes, totalBytes: typeof total === 'number' && Number.isSafeInteger(total) &&
    total > 0 && total >= downloadedBytes ? total : null };
}

const readyMessages: Record<Extract<Phase, { kind: 'ready' }>['status'], [string, string]> = {
  current: ['Trycord is up to date', 'Opening Trycord.'],
  unconfigured: ['No update feed configured', 'Opening the installed version of Trycord.'],
  'store-managed': ['Opening Trycord', 'Your app store manages updates for this installation.'],
  installed: ['Update applied', 'Opening Trycord.'],
};

function message(phase: Phase): [string, string] {
  switch (phase.kind) {
    case 'checking': return ['Checking for updates', 'Looking for a new Trycord app release.'];
    case 'available': return ['Update available', 'Trycord ' + phase.version + ' is ready to install.'];
    case 'installing': {
      switch (phase.progress.stage) {
        case 'preparing': return ['Preparing Trycord ' + phase.version, 'Checking that the selected release is still available.'];
        case 'downloading': return ['Downloading Trycord ' + phase.version, 'Keep Trycord open while the update downloads.'];
        case 'verifying': return ['Verifying the update', 'Checking the downloaded file against Trycord’s release signature.'];
        case 'handoff': return ['Starting the installer', 'The update is verified. Trycord may close while the installer runs.'];
      }
    }
    case 'failed': return phase.step === 'install'
      ? ['Could not install the update', 'Check again, or continue with the installed version.']
      : ['Could not check for updates', 'Retry now, or open the installed version.'];
    case 'ready': return readyMessages[phase.status];
  }
}

function fileSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KiB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MiB`;
}

export function NativeLaunch({ invoke, onReady, mode = 'desktop' }: NativeLaunchProps) {
  const [phase, setPhase] = useState<Phase>(() => mode === 'store'
    ? { kind: 'ready', status: 'store-managed' } : { kind: 'checking' });
  const [attempt, setAttempt] = useState(0);
  const amountId = useId();
  const callbacks = useRef({ invoke, onReady });
  const finished = useRef(false);
  const installing = useRef(false);
  callbacks.current = { invoke, onReady };

  function finish() {
    if (finished.current || installing.current) return;
    finished.current = true;
    callbacks.current.onReady();
  }

  useEffect(() => {
    if (mode === 'store') return;
    let live = true;
    // React development remount checks must not kick off duplicate updater calls.
    queueMicrotask(() => {
      if (!live || finished.current) return;
      void (async () => {
        try {
          const answer = await callbacks.current.invoke('native_update_check');
          if (!live || finished.current) return;
          const next = checked(answer);
          if (next.kind === 'available' && next.automatic) void install(next.version);
          else setPhase(next);
        } catch {
          if (live && !finished.current) setPhase({ kind: 'failed', step: 'check' });
        }
      })();
    });
    return () => { live = false; };
  }, [attempt, mode]);

  const ready = phase.kind === 'ready';
  useEffect(() => {
    if (!ready) return;
    const reduceMotion = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const timer = setTimeout(finish, reduceMotion ? 0 : 650);
    return () => clearTimeout(timer);
  }, [ready]);

  async function install(version: string) {
    if (installing.current || finished.current) return;
    installing.current = true;
    setPhase({ kind: 'installing', version, progress: { stage: 'preparing' } });
    try {
      const progress = nativeProgressChannel(event => {
        const next = progressEvent(event);
        if (!next || !installing.current) return;
        setPhase(current => {
          if (current.kind !== 'installing' || current.version !== version) return current;
          const prior = current.progress;
          if (progressOrder[next.stage] < progressOrder[prior.stage] ||
              (next.stage === 'downloading' && prior.stage === 'downloading' &&
                next.downloadedBytes <= prior.downloadedBytes)) return current;
          return { ...current, progress: next };
        });
      });
      // Rust independently checks the selected version and verifies the signed bytes.
      try {
        await callbacks.current.invoke('native_update_install', { expectedVersion: version, progress });
      } finally {
        progress.onmessage = () => {};
      }
      setPhase({ kind: 'ready', status: 'installed' });
    } catch {
      setPhase({ kind: 'failed', step: 'install' });
    } finally { installing.current = false; }
  }

  const [title, detail] = message(phase);
  const working = phase.kind === 'checking' || phase.kind === 'installing';
  const progress = phase.kind === 'installing' ? phase.progress : null;
  const download = progress?.stage === 'downloading' ? progress : null;
  const percent = download?.totalBytes
    ? Math.floor(download.downloadedBytes / download.totalBytes * 100) : undefined;
  const byteDetail = download ? download.totalBytes
    ? `${fileSize(download.downloadedBytes)} of ${fileSize(download.totalBytes)}` : `${fileSize(download.downloadedBytes)} downloaded` : undefined;
  const progressLabel = progress ? {
    preparing: 'Preparing update', downloading: 'Update download progress',
    verifying: 'Verifying update signature', handoff: 'Starting update installer',
  }[progress.stage] : 'Update check in progress';

  return <main className="tc-native-launch">
    <section className="tc-native-launch-panel" aria-label="Trycord startup" data-phase={phase.kind}>
      <div className="tc-native-launch-brand"><img src={mark} alt="" width="44" height="44" /><span>Trycord</span></div>
      <div aria-live="polite" aria-atomic="true">
        <h1>{title}</h1>
        <p>{detail}</p>
      </div>
      {working ? <div className="tc-native-launch-progress">
        <div className="tc-native-launch-track" role="progressbar"
          aria-label={progressLabel} aria-valuenow={percent}
          aria-valuetext={percent === undefined ? undefined : byteDetail}
          aria-describedby={byteDetail && percent === undefined ? amountId : undefined}
          data-progress={percent === undefined ? 'indeterminate' : 'determinate'}>
          <span style={percent === undefined ? undefined : { inlineSize: `${percent}%` }} />
        </div>
        {byteDetail ? <div className="tc-native-launch-amount" id={amountId} aria-hidden={percent === undefined ? undefined : true}>
          <span>{byteDetail}</span>{percent === undefined ? null : <strong>{percent}%</strong>}
        </div> : null}
      </div> : null}
      {!ready ? <div className="tc-native-launch-actions">
        {phase.kind === 'available' ? <Button onClick={() => void install(phase.version)}>Install update</Button> : null}
        {phase.kind === 'failed' ? <Button onClick={() => {
          setPhase({ kind: 'checking' }); setAttempt(value => value + 1);
        }}>Check again</Button> : null}
        {phase.kind !== 'installing' ? <Button tone="quiet" onClick={finish}>Continue without updating</Button> : null}
      </div> : null}
    </section>
  </main>;
}
