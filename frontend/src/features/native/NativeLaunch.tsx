import { useEffect, useRef, useState } from 'react';
import { Button } from '../../ui/primitives';
import mark from '../../../assets/trycord-assets/app/favicon.svg';
import './native-launch.css';

export type NativeUpdateCommand = 'native_update_check' | 'native_update_install';
interface NativeLaunchProps {
  invoke: (command: NativeUpdateCommand, args?: Record<string, unknown>) => Promise<unknown>;
  onReady: () => void;
  mode?: 'desktop' | 'store';
}

type Phase =
  | { kind: 'checking' }
  | { kind: 'available'; version: string; automatic: boolean }
  | { kind: 'installing'; version: string }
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

const readyMessages: Record<Extract<Phase, { kind: 'ready' }>['status'], [string, string]> = {
  current: ['Trycord is up to date', 'Opening your instance selector.'],
  unconfigured: ['No update feed configured', 'Opening the installed version of Trycord.'],
  'store-managed': ['Opening Trycord', 'Your app store manages updates for this installation.'],
  installed: ['Update applied', 'Opening Trycord.'],
};

function message(phase: Phase): [string, string] {
  switch (phase.kind) {
    case 'checking': return ['Checking for updates', 'Looking for a new Trycord app release.'];
    case 'available': return ['Update available', 'Trycord ' + phase.version + ' is ready to install.'];
    case 'installing': return ['Installing Trycord ' + phase.version, 'Keep Trycord open while the update is applied.'];
    case 'failed': return phase.step === 'install'
      ? ['Could not install the update', 'Check again, or continue with the installed version.']
      : ['Could not check for updates', 'Retry now, or open the installed version.'];
    case 'ready': return readyMessages[phase.status];
  }
}

export function NativeLaunch({ invoke, onReady, mode = 'desktop' }: NativeLaunchProps) {
  const [phase, setPhase] = useState<Phase>(() => mode === 'store'
    ? { kind: 'ready', status: 'store-managed' } : { kind: 'checking' });
  const [attempt, setAttempt] = useState(0);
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
    setPhase({ kind: 'installing', version });
    try {
      // The native updater independently checks the selected version and signature.
      await callbacks.current.invoke('native_update_install', { expectedVersion: version });
      setPhase({ kind: 'ready', status: 'installed' });
    } catch {
      setPhase({ kind: 'failed', step: 'install' });
    } finally { installing.current = false; }
  }

  const [title, detail] = message(phase);
  const working = phase.kind === 'checking' || phase.kind === 'installing';
  return <main className="tc-native-launch">
    <section className="tc-native-launch-panel" aria-label="Trycord startup" data-phase={phase.kind}>
      <div className="tc-native-launch-brand"><img src={mark} alt="" width="44" height="44" /><span>Trycord</span></div>
      <div aria-live="polite" aria-atomic="true">
        <h1>{title}</h1>
        <p>{detail}</p>
      </div>
      {working ? <div className="tc-native-launch-track" role="progressbar"
        aria-label={phase.kind === 'checking' ? 'Update check in progress' : 'Update installation in progress'}><span /></div> : null}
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
