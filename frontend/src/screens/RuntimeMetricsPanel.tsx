import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { RuntimeGraphs } from './RuntimeGraphs';
import { RuntimeUtilization } from './RuntimeUtilization';
import { record, numeric, samples, pollDelay, type MetricRecord as RecordValue } from './runtimeHistory';
import { Button, Notice } from '../ui/primitives';
import { platformAdminApi as api } from '../platform/platformAdminApi';

function whole(value: unknown): string {
  const number = numeric(value);
  return number === null ? 'Not reported' : Math.round(number).toLocaleString();
}
function percent(value: unknown, multiplier = 1): string {
  const number = numeric(value);
  return number === null ? 'Not reported' : (number * multiplier).toFixed(1) + '%';
}
function mib(value: unknown): string {
  const number = numeric(value);
  return number === null ? 'Not reported' : (number / 1048576).toFixed(1) + ' MiB';
}
function stamp(value: unknown): string {
  if (typeof value !== 'string' || value.length > 64) return 'Not reported';
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toLocaleString() : 'Not reported';
}

export function RuntimeMetricsPanel() {
  const [snapshot, setSnapshot] = useState<RecordValue | null>(null);
  const [waiting, setWaiting] = useState(false);
  const [error, setError] = useState('');
  const [live, setLive] = useState(true);
  const [visible, setVisible] = useState(() => !document.hidden);
  const [lastRead,setLastRead]=useState<number|null>(null);
  const pending = useRef<AbortController | null>(null);
  const cadence = useRef(10000);
  const failures = useRef(0);
  const cancel = useCallback(() => {
    pending.current?.abort(); pending.current=null;
  }, []);
  const refresh = useCallback(async (automatic = false) => {
    if (pending.current || document.hidden) return;
    const controller = new AbortController();
    pending.current = controller;
    setWaiting(true);
    try {
      const result = record(await api.runtimeResources(controller.signal, automatic));
      if (typeof result.running !== 'boolean' || !Array.isArray(result.history) || !result.runtime || typeof result.runtime !== 'object') {
        throw new Error('Unsupported runtime response');
      }
      if (!controller.signal.aborted) {
        cadence.current=pollDelay(result.intervalMs);
        failures.current=0;
        setSnapshot(result);setLastRead(Date.now());setError('');
      }
    } catch (failure) {
      if (!controller.signal.aborted) {
        failures.current++;
        const status = record(failure).status;
        if(status===401||status===403){setSnapshot(null);setLastRead(null);setLive(false);}
        if(status===404)setLive(false);
        setError(status === 404 ? 'Runtime metrics are not available on this backend version.'
          : status === 401 || status === 403 ? 'You do not have permission to read runtime metrics.'
          : 'Unable to read runtime metrics. Refresh to try again.');
      }
    } finally {
      if (pending.current === controller) {
        pending.current = null; setWaiting(false);
      }
    }
  }, []);
  useEffect(() => {
    const change=()=>setVisible(!document.hidden);
    document.addEventListener('visibilitychange',change);
    return ()=>{document.removeEventListener('visibilitychange',change);cancel();};
  }, [cancel]);
  useEffect(()=>{
    if(!live||!visible){cancel();setWaiting(false);return;}
    let stopped=false;let timer:ReturnType<typeof setTimeout>;
    async function tick(){
      await refresh(true);
      if(!stopped)timer=setTimeout(()=>void tick(),pollDelay(cadence.current,failures.current));
    }
    void tick();
    return ()=>{stopped=true;clearTimeout(timer);cancel();};
  },[live,visible,refresh,cancel]);
  const runtime = record(snapshot?.runtime), policy = record(runtime.policy);
  const host = record(runtime.host), counters = record(runtime.counters), threads = record(runtime.cpuThreads ?? snapshot?.cpuThreads);
  const allHistory=useMemo(()=>samples(snapshot?.history),[snapshot]);
  const history=allHistory.slice(-6).map(p=>p.data);
  const last = history.at(-1) ?? {};
  const name = ['feather', 'core', 'performance'].includes(String(policy.profile)) ? String(policy.profile) : 'Not reported';
  const mode = ['single', 'multi', 'single-thread', 'multi-thread', 'single-threaded', 'multi-threaded'].includes(String(threads.mode))
    ? String(threads.mode) : typeof policy.multithreadingRequested === 'boolean'
      ? (policy.multithreadingRequested ? 'Multi-thread requested' : 'Single-thread requested') : 'Not reported';
  const metrics = [
    ['Active profile', name], ['Worker slots', whole(runtime.workers)], ['Active jobs', whole(runtime.active)],
    ['Sleeping workers', whole(runtime.waiting)], ['Effective CPUs', whole(host.effectiveCpuCount)],
    ['Process RSS', mib(last.rssBytes)], ['Heap used', mib(last.heapUsedBytes)],
    ['Process CPU (100% = one core)', percent(last.cpuOneCorePercent)],
    ['Event loop utilization', percent(last.eventLoopUtilization, 100)],
    ['Claim queries (since startup)', whole(counters.claimQueries)], ['Completed jobs (since startup)', whole(counters.completed)],
    ['CPU execution mode', mode],
    ['CPU threads configured', whole(threads.configuredThreads ?? policy.cpuThreads)],
    ['CPU pool workers', whole(threads.workerCount ?? threads.workers)],
    ['CPU tasks active', whole(threads.active)], ['CPU tasks queued', whole(threads.queued)],
    ['Effective max claims / second', whole(policy.claimRate ?? policy.maxClaimsPerSecond)],
    ['Idle poll minimum (ms)', whole(policy.idleMinMs)], ['Idle poll maximum (ms)', whole(policy.idleMaxMs)],
  ];
  return <section className="ta-runtime-panel" aria-label="Runtime performance snapshot">
    <div className="ta-config-section-head">
      <h3 className="ops-section-title">Runtime performance snapshot</h3>
      <div className="ta-observatory-controls">
        <Button tone="quiet" onClick={() => setLive(v=>!v)}>{live?'Pause live':'Resume live'}</Button>
        <Button tone="quiet" onClick={() => void refresh()} disabled={waiting||!visible}>{waiting ? 'Reading…' : 'Refresh runtime'}</Button>
      </div>
    </div>
    <p className="ta-config-copy">Private operator measurements. Updates automatically while this view is visible; pauses in hidden tabs. Saved settings may require a restart.</p>
    {error ? <Notice tone="bad">{error}{snapshot ? ' Previous snapshot is shown below.' : ''}</Notice> : null}
    {!snapshot && !waiting && !error ? <p className="ta-config-copy">Refresh to inspect the effective worker budget and latest samples.</p> : null}
    {snapshot ? <>
      <p className="ta-config-copy" role="status">{error?'Stale snapshot':!live||!visible?'Live view paused':snapshot.running?'Live · sampler running':'Sampler disabled or stopped'} · {whole(snapshot.sampleCount)} retained samples · newest: {stamp(last.timestamp)} · read: {lastRead?new Date(lastRead).toLocaleTimeString():'—'}</p>
      <RuntimeUtilization runtime={runtime} last={last}/>
      <RuntimeGraphs history={allHistory} intervalMs={snapshot.intervalMs}/>
      <dl className="ta-runtime-metrics">
        {metrics.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
      </dl>
      {history.length ? <div className="ta-runtime-history" tabIndex={0} role="region" aria-label="Recent resource samples">
        <table><thead><tr><th scope="col">Sample</th><th scope="col">CPU (one core)</th><th scope="col">RSS</th><th scope="col">Active jobs</th></tr></thead>
          <tbody>{history.map((sample, index) => <tr key={index}><td>{stamp(sample.timestamp)}</td><td>{percent(sample.cpuOneCorePercent)}</td><td>{mib(sample.rssBytes)}</td><td>{whole(sample.activeJobs)}</td></tr>)}</tbody>
        </table>
      </div> : null}
    </> : null}
  </section>;
}
