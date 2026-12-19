#!/usr/bin/env node
// Linux-only, read-only snapshot. Does not read .env, command lines or logs.
import { readFileSync, statfsSync } from 'node:fs';
import { arch, availableParallelism, release, totalmem } from 'node:os';
import { performance } from 'node:perf_hooks';
import { parseArgs } from 'node:util';

const { values } = parseArgs({ options: {
  pid: { type: 'string' }, port: { type: 'string', default: '9971' },
  seconds: { type: 'string', default: '10' },
} });
const integer = (raw, min, max) => /^\d+$/.test(raw ?? '') && Number(raw) >= min && Number(raw) <= max;
if (process.platform !== 'linux' || !integer(values.port, 1, 65535)
  || !integer(values.seconds, 1, 60) || (values.pid !== undefined && !integer(values.pid, 1, 2 ** 31 - 1))) {
  console.error('Usage on Linux: node longevity-baseline.mjs [--pid NUM] [--port 9971] [--seconds 10]');
  process.exit(2);
}
const read = file => readFileSync(file, 'utf8');
const mib = bytes => Math.round(bytes / 1048576);
function hostCpu() {
  const values = read('/proc/stat').split('\n', 1)[0].trim().split(/\s+/).slice(1, 9).map(Number);
  return { total: values.reduce((a, b) => a + b, 0), idle: values[3] + values[4] };
}
function processStats(pid) {
  if (!pid) return null;
  try {
    const stat = read('/proc/' + pid + '/stat');
    const parts = stat.slice(stat.lastIndexOf(')') + 2).trim().split(/\s+/);
    const rss = /^VmRSS:\s+(\d+)\s+kB/m.exec(read('/proc/' + pid + '/status'));
    return { ticks: Number(parts[11]) + Number(parts[12]), start: parts[19], rssMiB: rss ? mib(Number(rss[1]) * 1024) : null };
  } catch { return null; }
}
async function ready() {
  const start = performance.now();
  try {
    const response = await fetch('http://127.0.0.1:' + values.port + '/ready',
      { signal: AbortSignal.timeout(2500), redirect: 'manual' });
    await response.body?.cancel();
    return { status: response.status, milliseconds: Math.round(performance.now() - start) };
  } catch { return { status: null, milliseconds: null }; }
}
const before = hostCpu();
const procBefore = processStats(values.pid);
const first = await ready();
const sampleStart = performance.now();
await new Promise(resolve => setTimeout(resolve, Number(values.seconds) * 1000));
const after = hostCpu();
const procAfter = processStats(values.pid);
const elapsed = Math.round(performance.now() - sampleStart);
const last = await ready();
const intervalTicks = after.total - before.total;
const sameProcess = procBefore && procAfter && procBefore.start === procAfter.start;
const pct = n => intervalTicks > 0 ? Math.round(1000 * n / intervalTicks) / 10 : null;
const available = /^MemAvailable:\s+(\d+)\s+kB/m.exec(read('/proc/meminfo'));
const disk = statfsSync('.');
console.log(JSON.stringify({
  sampledAt: new Date().toISOString(), sampleMilliseconds: elapsed,
  architecture: arch(), kernel: release(), node: process.version, availableCores: availableParallelism(),
  hostMiB: mib(totalmem()), hostAvailableMiB: available ? mib(Number(available[1]) * 1024) : null,
  currentFilesystemAvailableMiB: mib(disk.bsize * disk.bavail),
  hostCpuBusyPercent: pct(intervalTicks - (after.idle - before.idle)),
  selectedProcess: !values.pid ? 'not selected' : sameProcess ? {
    rssMiB: procAfter.rssMiB, systemCpuCapacityPercent: pct(procAfter.ticks - procBefore.ticks),
  } : 'unavailable or changed during sampling',
  loopbackReadiness: [first, last],
}, null, 2));
