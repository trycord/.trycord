export type MetricRecord = Record<string, unknown>;
export function record(value: unknown): MetricRecord {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as MetricRecord : {};
}
export function numeric(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;
}
export type Point = { time: number; value: number | null; gap: boolean };
export type ResourceSample = { time: number; data: MetricRecord };
export function samples(raw: unknown): ResourceSample[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(-1440).map(record).flatMap(data => {
    const time = typeof data.timestamp === 'string' && data.timestamp.length <= 64 ? Date.parse(data.timestamp) : NaN;
    return Number.isFinite(time) ? [{ time, data }] : [];
  }).sort((a,b) => a.time-b.time);
}
export function metricPoints(history: ResourceSample[], key: string, factor = 1, counter = false, intervalMs = 10000): Point[] {
  return history.map((entry,i) => {
    const previous = history[i-1];
    const elapsed = previous ? entry.time - previous.time : 0;
    const sampledElapsed = numeric(entry.data.intervalMs);
    const gap = !previous || elapsed <= 0 || elapsed > intervalMs * 3 ||
      (sampledElapsed !== null && (sampledElapsed <= 0 || Math.abs(elapsed-sampledElapsed) > Math.max(1000, intervalMs)));
    let value = numeric(entry.data[key]);
    if (counter) {
      const prior = previous ? numeric(previous.data[key]) : null;
      value = !gap && value !== null && prior !== null && value >= prior ? (value-prior)/(elapsed/1000) : null;
    }
    const scaled = value === null ? null : value * factor;
    return { time:entry.time, value:scaled !== null && Number.isFinite(scaled) ? scaled : null, gap };
  });
}
export function graphPath(points: Point[], start: number, end: number, ceiling: number, width = 300, height = 88) {
  let pen = false;
  return points.map(p => {
    if (p.value === null) { pen = false; return ''; }
    const x = Math.max(0, Math.min(width, width * (p.time-start)/Math.max(1,end-start)));
    const y = height - height * Math.min(1, p.value/ceiling);
    const move = !pen || p.gap;
    pen = true;
    return (move?'M':'L')+x.toFixed(2)+' '+y.toFixed(2);
  }).join(' ');
}
export function pollDelay(interval: unknown, failures = 0) {
  const ms = numeric(interval) ?? 10000;
  return Math.min(60000, Math.max(2000, Math.min(30000, ms)) * 2 ** Math.min(3,failures));
}

export function utilization(used:unknown,total:unknown) {
  const value=numeric(used), capacity=numeric(total);
  if(value===null||capacity===null||capacity===0) return null;
  const percent=value/capacity*100;
  return Number.isFinite(percent)?{percent,filled:Math.min(100,percent)}:null;
}
