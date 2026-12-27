import { useState } from 'react';

export type SystemSnapshot = {
  timestamp: string; hostname: string; platform: string; arch: string; uptimeSeconds: number; loadAverage: number[];
  cpu: { cores: number; percent: number | null; perCore: (number | null)[] };
  memory: { totalBytes: number; usedBytes: number; availableBytes: number; swapTotalBytes: number | null; swapUsedBytes: number | null };
  storage: { mount: string; totalBytes: number; usedBytes: number; availableBytes: number }[];
  network: { name: string; rxBytesPerSec: number | null; txBytesPerSec: number | null }[];
  temperatures: { name: string; celsius: number }[]; fans: { name: string; rpm: number }[];
  processes: { pid: number; name: string; cpuPercent: number; rssBytes: number }[];
};
export const HISTORY_WINDOW_MS = 5 * 60_000;
export const HISTORY_CAPACITY = 60;
export type HostSample = { host: string; at: number; cpu: number | null; memory: number | null; temperature: number | null; cpuTemperature: number | null; rp1Temperature: number | null; rx: number | null; tx: number | null };
type Metric = 'cpu' | 'memory' | 'temperature' | 'cpuTemperature' | 'rp1Temperature' | 'rx' | 'tx';
const finite = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);
const measurement = (n: unknown) => finite(n) ? n : null;
export const bytes = (v: number | null | undefined) => !finite(v) ? 'Unavailable' : v >= 1024 ** 3 ? `${(v / 1024 ** 3).toFixed(2)} GiB` : v >= 1024 ** 2 ? `${(v / 1024 ** 2).toFixed(1)} MiB` : v >= 1024 ? `${(v / 1024).toFixed(1)} KiB` : `${Math.round(v)} B`;
export const pct = (v: number | null | undefined) => !finite(v) ? 'Measuring…' : `${v.toFixed(1)}%`;
const ratio = (used: number | null, total: number | null) => finite(used) && finite(total) && total > 0 ? Math.max(0, Math.min(100, used / total * 100)) : null;
const rate = (v: number | null) => finite(v) ? `${bytes(v)}/s` : 'Measuring…';
const temperature = (v: number | null) => finite(v) ? `${v.toFixed(1)} °C` : 'Unavailable';
const duration = (s: number) => `${Math.floor(s / 86400)}d ${Math.floor(s % 86400 / 3600)}h ${Math.floor(s % 3600 / 60)}m`;
export function thermalState(value: number | null) {
  if (!finite(value)) return 'unavailable';
  if (value >= 80) return 'high';
  if (value >= 70) return 'warm';
  return 'normal';
}
export function sensorKind(name: string): 'rp1' | 'cpu' | 'other' {
  if (/rp1/i.test(name)) return 'rp1';
  if (/(?:cpu|soc[_ -]?thermal|coretemp|k10temp)/i.test(name)) return 'cpu';
  return 'other';
}
function peakTemperature(host: SystemSnapshot, kind?: 'rp1' | 'cpu') {
  const values = host.temperatures.filter(s => !kind || sensorKind(s.name) === kind).map(s => s.celsius).filter(finite);
  return values.length ? Math.max(...values) : null;
}
function networkRate(host: SystemSnapshot, field: 'rxBytesPerSec' | 'txBytesPerSec') {
  const values = host.network.filter(n => n.name !== 'lo').map(n => n[field]).filter(finite);
  return values.length ? values.reduce((a, b) => a + b, 0) : null;
}
// Keep only scalar readings from actual responses. No full snapshots, storage, timers, or extra network requests.
export function appendHostSample(history: HostSample[], host: SystemSnapshot): HostSample[] {
  const at = Date.parse(host.timestamp);
  if (!Number.isFinite(at)) return history;
  const identity = `${host.hostname}/${host.platform}/${host.arch}`;
  const previous = history.at(-1);
  const samples = previous?.host === identity ? history : [];
  if (samples.length && at <= samples[samples.length - 1]!.at) return samples;
  const sample: HostSample = {
    host: identity, at, cpu: measurement(host.cpu.percent), memory: ratio(host.memory.usedBytes, host.memory.totalBytes),
    temperature: peakTemperature(host), cpuTemperature: peakTemperature(host, 'cpu'), rp1Temperature: peakTemperature(host, 'rp1'), rx: networkRate(host, 'rxBytesPerSec'), tx: networkRate(host, 'txBytesPerSec'),
  };
  return [...samples.filter(s => s.at >= at - HISTORY_WINDOW_MS), sample].slice(-HISTORY_CAPACITY);
}
function meter(value: number | null) {
  return value == null ? null : <progress max={100} value={Math.max(0, Math.min(100, value))} />;
}
type Series = { metric: Metric; label: string; color: string };
function Chart({ history, name, series, limit = 100, format, warning, high }: { history: HostSample[]; name: string; series: Series[]; limit?: number; format: (v: number) => string; warning?: number; high?: number }) {
  const end = history.at(-1)?.at ?? 0;
  const x = (t: number) => 8 + Math.max(0, Math.min(1, (t - end + HISTORY_WINDOW_MS) / HISTORY_WINDOW_MS)) * 304;
  const y = (v: number) => 76 - Math.max(0, Math.min(1, v / limit)) * 62;
  const received = history.some(sample => series.some(s => finite(sample[s.metric])));
  const segments = (metric: Metric) => {
    const result: [number, number][][] = []; let current: [number, number][] = []; let last: number | null = null;
    for (const sample of history) {
      const value = sample[metric];
      // Paused tabs, interruptions, and missing sensor values are gaps, not interpolated measurements.
      if (!finite(value) || (last != null && sample.at - last > 12_000)) { if (current.length) result.push(current); current = []; }
      if (finite(value)) current.push([x(sample.at), y(value)]);
      last = sample.at;
    }
    if (current.length) result.push(current);
    return result;
  };
  return <div className="ta-system-chart">
    <div className="ta-system-chart-scale"><span>{format(limit)}</span><span>{format(0)}</span></div>
    <svg viewBox="0 0 320 90" preserveAspectRatio="none" role="img" aria-label={`${name}, actual measurements over the last five minutes`}>
      {[14, 45, 76].map(line => <line key={line} className="ta-system-chart-gridline" x1="8" x2="312" y1={line} y2={line} />)}
      {warning != null ? <line className="ta-system-chart-threshold is-warm" x1="8" x2="312" y1={y(warning)} y2={y(warning)} /> : null}
      {high != null ? <line className="ta-system-chart-threshold is-high" x1="8" x2="312" y1={y(high)} y2={y(high)} /> : null}
      {series.flatMap(s => segments(s.metric).map((points, index) => points.length === 1
        ? <circle key={`${s.metric}-${index}`} cx={points[0]![0]} cy={points[0]![1]} r="2.5" fill={s.color} />
        : <polyline key={`${s.metric}-${index}`} points={points.map(p => p.join(',')).join(' ')} fill="none" stroke={s.color} strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />))}
    </svg>
    {!received ? <span className="ta-system-chart-empty">Waiting for measurements</span> : history.length < 2 ? <span className="ta-system-chart-empty">Collecting history…</span> : null}
    <div className="ta-system-chart-time"><span>−5m</span><span>Latest</span></div>
    {series.length > 1 ? <div className="ta-system-chart-legend">{series.map(s => <span key={s.metric}><i style={{ background: s.color }} />{s.label}</span>)}</div> : null}
  </div>;
}
const BRAND = 'var(--brand, #ff4d24)';
const BLUE = 'var(--ta-monitor-blue, #74b6ff)';
const GREEN = 'var(--ta-monitor-green, #52cba6)';
const TEMP = 'var(--ta-monitor-warm, #efb35c)';
export function SystemMonitorHost({ host, history, stale }: { host: SystemSnapshot; history: HostSample[]; stale: boolean }) {
  const [sort, setSort] = useState<'memory' | 'cpu'>('memory');
  const cpu = host.cpu.percent, ram = ratio(host.memory.usedBytes, host.memory.totalBytes);
  const cpuTemp = peakTemperature(host, 'cpu'), rp1Temp = peakTemperature(host, 'rp1'), temp = cpuTemp ?? peakTemperature(host), thermal = thermalState(cpuTemp);
  const tempSeries: Series[] = cpuTemp != null || rp1Temp != null ? [
    ...(cpuTemp != null ? [{metric:'cpuTemperature' as const,label:'CPU',color:TEMP}] : []),
    ...(rp1Temp != null ? [{metric:'rp1Temperature' as const,label:'RP1 ADC',color:BLUE}] : []),
  ] : [{metric:'temperature',label:'Reported sensor peak',color:TEMP}];
  const rx = networkRate(host, 'rxBytesPerSec'), tx = networkRate(host, 'txBytesPerSec');
  const networkLimit = Math.max(1024, ...history.flatMap(s => [s.rx, s.tx]).filter(finite));
  const tempLimit = Math.max(100, Math.ceil(Math.max(0, ...history.flatMap(s => [s.temperature, s.cpuTemperature, s.rp1Temperature]).filter(finite)) / 10) * 10);
  const processes = [...host.processes].sort((a, b) => (sort === 'cpu' ? b.cpuPercent - a.cpuPercent : b.rssBytes - a.rssBytes) || a.pid - b.pid);
  const stoppedFan = host.fans.some(f => f.rpm === 0) || host.fans.length === 0;
  return <div className={`ta-system-host${stale ? ' is-stale' : ''}`}>
    <div className="ta-system-context"><div><strong>{host.hostname}</strong><span>{host.platform} · {host.arch}</span></div><div><span>Uptime</span><strong>{duration(host.uptimeSeconds)}</strong></div><div><span>Load average</span><strong>{host.loadAverage.map(n => n.toFixed(2)).join(' / ')}</strong></div><div><span>History</span><strong>{history.length}/{HISTORY_CAPACITY} readings</strong></div></div>
    <div className="ta-system-grid">
      <article className="ta-system-metric"><header><h3>CPU</h3><span>{host.cpu.cores} logical CPUs</span></header><strong className="ta-system-value">{pct(cpu)}</strong><Chart name="CPU utilization" history={history} series={[{metric:'cpu', label:'CPU', color:BRAND}]} format={v => `${v}%`} />
        <details className="ta-system-details"><summary>Per-core utilization</summary><div className="ta-system-cores">{host.cpu.perCore.map((value, i) => <div key={i}><span>Core {i + 1}</span>{meter(value)}<span>{pct(value)}</span></div>)}</div></details>
      </article>
      <article className="ta-system-metric"><header><h3>Memory</h3><span>{bytes(host.memory.totalBytes)} total</span></header><strong className="ta-system-value">{bytes(host.memory.usedBytes)} <small>{pct(ram)}</small></strong><Chart name="Memory utilization" history={history} series={[{metric:'memory', label:'RAM', color:BLUE}]} format={v => `${v}%`} /><p className="ta-system-caption">{bytes(host.memory.availableBytes)} available</p><div className="ta-system-row"><span>Swap</span><strong>{host.memory.swapTotalBytes === 0 ? 'Not configured' : `${bytes(host.memory.swapUsedBytes)} / ${bytes(host.memory.swapTotalBytes)}`}</strong></div>{meter(ratio(host.memory.swapUsedBytes, host.memory.swapTotalBytes))}</article>
      <article className="ta-system-metric ta-system-thermal" data-thermal={thermal}><header><h3>Temperatures</h3><span className="ta-system-thermal-badge">{thermal === 'high' ? 'High' : thermal === 'warm' ? 'Warm' : thermal === 'normal' ? 'Normal' : temp != null ? 'CPU unclassified' : 'Unavailable'}</span></header><strong className="ta-system-value">{temperature(temp)}</strong><p className="ta-system-caption">{cpuTemp != null ? 'Highest reported CPU sensor' : 'Highest reported sensor (not classified as CPU)'}</p>{rp1Temp != null ? <div className="ta-system-row"><span>RP1 ADC</span><strong>{temperature(rp1Temp)}</strong></div> : null}<Chart name="Reported temperature readings" history={history} series={tempSeries} limit={tempLimit} format={v => `${v}°`} warning={cpuTemp != null ? 70 : undefined} high={cpuTemp != null ? 80 : undefined} />
        {thermal === 'high' || thermal === 'warm' ? <p className="ta-system-thermal-note">{thermal === 'high' ? 'High temperature. Check cooling and current workload.' : 'Warm. Monitor temperature under sustained load.'}{thermal === 'high' && stoppedFan ? ' No active fan RPM is reported; check the physical cooler.' : ''}</p> : null}
        <div className="ta-system-thermal-list">{host.temperatures.map((s, i) => <div className="ta-system-row" key={i}><span>{s.name}</span><strong>{temperature(s.celsius)}</strong></div>)}<h4>Fans</h4>{host.fans.length ? host.fans.map((f, i) => <div key={i} className="ta-system-row"><span>{f.name}</span><strong>{f.rpm === 0 ? '0 RPM · stopped / not detected' : `${f.rpm.toLocaleString()} RPM`}</strong></div>) : <p className="ta-system-caption">No fan RPM sensor available.</p>}</div>
        <p className="ta-system-caption">CPU monitor guide: warm ≥70°C, high ≥80°C. Hardware limits vary. {rp1Temp != null ? 'RP1 ADC is an uncalibrated sensor; CPU thresholds do not apply.' : ''}</p>
      </article>
      <article className="ta-system-metric"><header><h3>Network</h3><span>Non-loopback interfaces</span></header><div className="ta-system-network-values"><div><span>Receive</span><strong>{rate(rx)}</strong></div><div><span>Transmit</span><strong>{rate(tx)}</strong></div></div><Chart name="Network transfer rates" history={history} series={[{metric:'rx',label:'Receive',color:GREEN},{metric:'tx',label:'Transmit',color:BLUE}]} limit={networkLimit} format={v => rate(v)} />
        <details className="ta-system-details"><summary>Per-interface traffic</summary>{host.network.map(n => <div key={n.name} className="ta-system-disk"><b>{n.name}</b><div className="ta-system-row"><span>Receive</span><strong>{rate(n.rxBytesPerSec)}</strong></div><div className="ta-system-row"><span>Transmit</span><strong>{rate(n.txBytesPerSec)}</strong></div></div>)}</details><p className="ta-system-caption">Virtual and tunnel interfaces may count the same traffic twice.</p>
      </article>
      <article className="ta-system-storage"><header><h3>Storage</h3><span>{host.storage.length} reported mounts</span></header>{host.storage.length ? host.storage.map((disk, i) => <div className="ta-system-disk" key={i}><div className="ta-system-row"><span>{disk.mount}</span><strong>{bytes(disk.usedBytes)} / {bytes(disk.totalBytes)}</strong></div>{meter(ratio(disk.usedBytes, disk.totalBytes))}<small>{bytes(disk.availableBytes)} available</small></div>) : <p>Storage measurements unavailable.</p>}</article>
      <article className="ta-system-process-panel"><header><h3>Processes</h3><div className="ta-system-sort" role="group" aria-label="Sort processes"><button type="button" aria-pressed={sort === 'memory'} onClick={() => setSort('memory')}>RAM</button><button type="button" aria-pressed={sort === 'cpu'} onClick={() => setSort('cpu')}>CPU</button></div></header><p className="ta-system-caption">Reported top {host.processes.length} by RAM · CPU is lifetime average, not instantaneous.</p>{processes.length ? <div className="ta-system-processes"><table><thead><tr><th>Process</th><th aria-sort={sort === 'cpu' ? 'descending' : 'none'}>CPU</th><th aria-sort={sort === 'memory' ? 'descending' : 'none'}>RAM</th></tr></thead><tbody>{processes.map(p => <tr key={p.pid}><td>{p.name} <small>#{p.pid}</small></td><td>{pct(p.cpuPercent)}</td><td>{bytes(p.rssBytes)}</td></tr>)}</tbody></table></div> : <p>Process inventory unavailable.</p>}</article>
    </div>
  </div>;
}
