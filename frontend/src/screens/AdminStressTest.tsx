import { useEffect, useRef, useState } from 'react';
import { request, ApiError } from '../platform/api';
import { Dialog } from '../ui/overlays';
import { Button, Notice } from '../ui/primitives';

type Sample = { elapsedMs: number; hashesPerSecond: number; eventLoopDelayMs: number; temperatureC: number | null };
type Run = { id: string; state: 'starting' | 'running' | 'stopping' | 'completed' | 'stopped' | 'aborted' | 'failed';
  reason: string | null; durationMs: number; elapsedMs: number; threads: number; dutyPercent: number;
  operations: number; hashesPerSecond: number; peakTemperatureC: number | null; samples: Sample[] };
type Status = { supported: boolean; available: boolean; reason: string | null; nonce: string | null; maxThreads: number;
  durations: number[]; thermalLimitC: number; temperatureC: number | null; cooldownMs: number; run: Run | null };
const endpoint = '/api/admin/diagnostics/stress-test';
const activeRun = (run: Run | null | undefined) => run && ['starting', 'running', 'stopping'].includes(run.state);
const format = (n: number) => Number.isFinite(n) ? n.toLocaleString() : '—';

function StressTrace({ samples }: { samples: Sample[] }) {
  if (samples.length < 2) return <p className="ta-config-copy">Graph appears after two measured samples.</p>;
  const max = Math.max(1, ...samples.map(s => s.hashesPerSecond));
  const last = samples.at(-1)?.elapsedMs || 1;
  const points = samples.map(s => `${8 + 284 * s.elapsedMs / last},${92 - 80 * s.hashesPerSecond / max}`).join(' ');
  return <figure className="ta-stress-chart">
    <figcaption>Measured cumulative SHA-256 operations/s · {format(max)} peak sampled average</figcaption>
    <svg viewBox="0 0 300 100" preserveAspectRatio="none" role="img" aria-label="Measured benchmark throughput over elapsed time">
      <path d="M8 12H292 M8 52H292 M8 92H292" fill="none" stroke="var(--edge)" />
      <polyline points={points} fill="none" stroke="var(--brand)" strokeWidth="2" vectorEffect="non-scaling-stroke" />
    </svg>
    <p className="ta-config-copy">Last measured event-loop delay: {format(samples.at(-1)!.eventLoopDelayMs)} ms.</p>
  </figure>;
}

export function AdminStressTest({ active, blocked }: {active: boolean; blocked: boolean}) {
  const [status, setStatus] = useState<Status | null>(null);
  const [duration, setDuration] = useState(5);
  const [threads, setThreads] = useState(1);
  const [duty, setDuty] = useState(25);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const flight = useRef(false);
  const version = useRef(0);
  const refresh = useRef<() => void>(() => {});
  useEffect(() => {
    if (!active && !activeRun(status?.run)) return;
    let ended = false, timer: ReturnType<typeof setTimeout>;
    let controller: AbortController | null = null;
    let reading = false;
    let intervalMs = 5000;
    let unauthorized = false;
    async function read() {
      if (ended || reading) return;
      if (flight.current || document.hidden) { timer = setTimeout(read, 1000); return; }
      reading = true;
      const generation = version.current;
      controller?.abort(); controller = new AbortController();
      try {
        const value = await request<Status>('GET', endpoint, { signal: controller.signal, cache: 'no-store', timeoutMs: 4000 });
        if (!ended && generation === version.current) {
          if (!Array.isArray(value.durations) || !Number.isInteger(value.maxThreads)) throw new Error('Unsupported status');
          intervalMs = activeRun(value.run) ? 1000 : 5000;
          setStatus(value); setThreads(t => Math.max(1, Math.min(t, value.maxThreads)));
          setUncertain(false);
          setMessage(previous => previous.startsWith('Status unavailable') ? '' : previous);
        }
      } catch (error) {
        intervalMs = 5000;
        if (!ended && generation === version.current) {
          const statusCode = error instanceof ApiError ? error.status : 0;
          unauthorized = [401,403,404].includes(statusCode);
          if (unauthorized) { setStatus(null); setConfirm(false); }
          setMessage(error instanceof ApiError && error.status === 404
            ? 'Status unavailable: update the backend to enable stress testing.'
            : 'Status unavailable. No action will be retried automatically; an active test has a hard deadline.');
          setUncertain(true);
        }
      } finally { reading = false; if (!ended && !unauthorized) timer = setTimeout(read, intervalMs); }
    }
    refresh.current = () => { if (!reading) { unauthorized = false; clearTimeout(timer); void read(); } };
    void read();
    return () => { ended = true; clearTimeout(timer); controller?.abort(); refresh.current = () => {}; };
  }, [active, !!activeRun(status?.run)]);

  async function action(stop: boolean) {
    if (flight.current || (!stop && (blocked || uncertain || !status?.available || !status.nonce)) || (stop && !activeRun(status?.run))) return;
    flight.current = true; version.current++; setBusy(true); setConfirm(false); setMessage('');
    try {
      const result = await request<Status>('POST', endpoint + (stop ? '/stop' : ''), { timeoutMs: 5000,
        body: stop ? { id: status!.run!.id } : { confirmation: 'start local stress test', nonce: status!.nonce, durationSeconds: duration, threads, dutyPercent: duty } });
      setStatus(result); setUncertain(false);
    } catch (error) {
      setUncertain(true);
      setMessage((error instanceof Error ? error.message + ' ' : '') + 'Check status before trying again. An accepted test stops independently at its deadline.');
    } finally { flight.current = false; setBusy(false); refresh.current(); }
  }

  const run = status?.run;
  const running = !!activeRun(run);
  return <section className="ta-observatory-setting-group ta-stress" aria-label="Local CPU stress test">
    <header><h2>Stress lab</h2><p className="ta-config-copy">A controlled, real CPU workload on this backend. No requests are sent to other servers, no user data is processed, and no clock or voltage settings are changed.</p></header>
    <dl className="ta-runtime-summary">
      <div><dt>CPU test capacity</dt><dd>{status ? Math.min(2,status.maxThreads) + ' worker threads' : 'Checking…'}</dd></div>
      <div><dt>Thermal reading</dt><dd>{status?.temperatureC == null ? 'Unavailable' : status.temperatureC + ' °C'}</dd></div>
      <div><dt>Test state</dt><dd>{running ? run!.state : status?.cooldownMs ? 'Cooling down' : status?.available ? 'Ready' : 'Unavailable'}</dd></div>
    </dl>
    {running ? <div className="ta-stress-actions"><Button tone="danger" disabled={busy || run!.state === 'stopping'} onClick={() => void action(true)}>Emergency stop</Button><Button tone="quiet" onClick={() => refresh.current()}>Refresh test status</Button></div> : null}
    {!running ? <><div className="ta-stress-options">
      <label className="ui-field">Duration<select className="ui-input" value={duration} disabled={!status?.available || busy || uncertain} onChange={e => setDuration(Number(e.currentTarget.value))}>{[5,10,20].filter(n => !status || status.durations.includes(n)).map(n => <option key={n} value={n}>{n} seconds</option>)}</select></label>
      <label className="ui-field">Worker threads<select className="ui-input" value={threads} disabled={!status?.available || busy || uncertain} onChange={e => setThreads(Number(e.currentTarget.value))}>{[1,2].filter(n => !status || n <= status.maxThreads).map(n => <option key={n} value={n}>{n}</option>)}</select></label>
      <label className="ui-field">CPU duty per worker<select className="ui-input" value={duty} disabled={!status?.available || busy || uncertain} onChange={e => setDuty(Number(e.currentTarget.value))}>{[25,50,75].map(n => <option key={n} value={n}>{n}%</option>)}</select></label>
    </div>
    <p className="ta-config-copy">Worker caps leave at least one logical core of nominal capacity outside the test. Stops for detected heat, low memory, event-loop delay, shutdown or elapsed time. Temperature protection needs a readable host sensor. A 60-second cooldown follows each run.</p>
    </> : null}
    {status?.reason ? <Notice>{status.reason}</Notice> : null}
    {status?.cooldownMs ? <p className="ta-config-copy">Next run in {Math.ceil(status.cooldownMs / 1000)} seconds.</p> : null}
    {message ? <Notice tone="bad">{message}</Notice> : null}
    {blocked ? <p className="ta-config-copy">Save or discard configuration edits before starting a test.</p> : null}
    {!running ? <div className="ta-stress-actions">
      <Button tone="quiet" onClick={() => refresh.current()}>Refresh test status</Button>
      <Button disabled={busy || blocked || uncertain || !status?.available || !status.nonce} onClick={() => setConfirm(true)}>Start stress test</Button>
    </div> : null}
    {run ? <>
      <div className="ta-config-row-head"><strong>{run.state.toUpperCase()} · {run.threads} × {run.dutyPercent}%</strong><span>{(run.elapsedMs / 1000).toFixed(1)} / {run.durationMs / 1000} s</span></div>
      <progress aria-label="Stress test elapsed time" value={run.elapsedMs} max={run.durationMs} />
      <dl className="ta-runtime-summary">
        <div><dt>SHA-256 operations</dt><dd>{format(run.operations)}</dd></div>
        <div><dt>Average operations/s</dt><dd>{format(run.hashesPerSecond)}</dd></div>
        <div><dt>Peak temperature</dt><dd>{run.peakTemperatureC == null ? 'Not measured' : run.peakTemperatureC + ' °C'}</dd></div>
      </dl>
      {run.reason ? <Notice>{run.reason}</Notice> : null}
      <StressTrace samples={run.samples} />
    </> : null}
    <Dialog open={confirm} title="Start local CPU stress test?" description={`Run ${threads} worker(s) at ${duty}% duty for up to ${duration} seconds. This may briefly slow the instance. Use Emergency stop if needed; the worker also has its own hard deadline.`} onClose={() => setConfirm(false)}
      actions={<><Button tone="quiet" onClick={() => setConfirm(false)}>Cancel</Button><Button tone="danger" disabled={busy || blocked || uncertain || !status?.available} onClick={() => void action(false)}>Confirm stress test</Button></>} />
  </section>;
}
