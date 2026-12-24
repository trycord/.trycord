'use strict';
const { Worker } = require('node:worker_threads');
const { randomUUID } = require('node:crypto');
const { performance } = require('node:perf_hooks');
const fs = require('node:fs');
const os = require('node:os');
const { hardware } = require('./runtime-budget');

const DURATIONS = Object.freeze([5, 10, 20]);
const COOLDOWN = 60000;
const MIB = 1048576;
const THERMAL_LIMIT = 75;
function temperature() {
  if (process.platform !== 'linux') return null;
  try {
    const raw = fs.readFileSync('/sys/class/thermal/thermal_zone0/temp', 'utf8').trim();
    const c = Number(raw) / 1000;
    return /^\d+$/.test(raw) && c > 0 && c < 150 ? Math.round(c * 10) / 10 : null;
  } catch { return null; }
}
function headroom() {
  const host = hardware();
  const free = process.availableMemory?.() ?? os.freemem();
  return { maxThreads: Math.max(0, Math.min(2, host.effectiveCpuCount - 1)), free, temperature: temperature() };
}
function deny(code, message) { throw { code, message }; }

function createStressController({ inspect = headroom, clock = () => performance.now(), now = () => Date.now(),
  spawn = data => new Worker(require.resolve('./runtime-stress-worker'), {
    workerData: data, env: {}, execArgv: [], resourceLimits: { maxOldGenerationSizeMb: 16, maxYoungGenerationSizeMb: 4, stackSizeMb: 2 },
  }), draining = () => false, busy = () => false } = {}) {
  let nonce = randomUUID(), active = null, recent = null, nextStart = 0, closed = false;
  function gate(host) {
    if (closed || draining() || busy()) return 'Backend is restarting or shutting down.';
    if (host.maxThreads < 1) return 'At least two available CPU cores are required.';
    if (!Number.isFinite(host.free) || host.free < 256 * MIB) return 'Less than 256 MiB of memory headroom.';
    if (host.temperature !== null && host.temperature >= THERMAL_LIMIT) return 'CPU temperature is at or above 75°C.';
    return null;
  }
  function publicRun(run) {
    if (!run) return null;
    const elapsedMs = Math.max(0, Math.min(run.durationMs, (run.ended ?? clock()) - run.started));
    const operations = run.slots.reduce((sum, slot) => sum + slot.operations, 0);
    return { id: run.id, state: run.state, reason: run.reason, startedAt: run.startedAt, durationMs: run.durationMs,
      elapsedMs: Math.round(elapsedMs), threads: run.threads, dutyPercent: run.duty, operations,
      hashesPerSecond: elapsedMs > 0 ? Math.round(operations * 1000 / elapsedMs) : 0,
      peakTemperatureC: run.peakTemperatureC, samples: run.samples.map(sample => ({ ...sample })) };
  }
  function status() {
    const h = inspect(), reason = gate(h);
    const cooldownMs = Math.max(0, Math.ceil(nextStart - clock()));
    return { supported: h.maxThreads > 0, available: !reason && !active && cooldownMs === 0,
      reason, nonce: !reason && !active && cooldownMs === 0 ? nonce : null,
      maxThreads: h.maxThreads, durations: DURATIONS, thermalLimitC: THERMAL_LIMIT,
      temperatureC: h.temperature, cooldownMs, run: publicRun(active || recent) };
  }
  function finish(run, state, reason) {
    if (active !== run) return;
    if (run.timer) clearInterval(run.timer);
    if (run.deadline) clearTimeout(run.deadline);
    run.state = state; run.reason = reason; run.ended = clock();
    recent = run; active = null; nextStart = clock() + COOLDOWN;
  }
  function stopRun(run, state, reason) {
    if (active !== run || run.state === 'stopping') return;
    run.state = 'stopping'; run.reason = reason;
    if (run.timer) clearInterval(run.timer);
    if (run.deadline) clearTimeout(run.deadline);
    run.stopState = state;
    if (!run.slots.length || run.slots.every(slot => slot.exited)) return finish(run, state, reason);
    for (const slot of run.slots) if (!slot.exited) slot.worker.terminate().catch(() => {});
    // Do not release the reservation until ALL workers have actually exited.
  }
  function sample(run) {
    if (active !== run || run.state !== 'running') return;
    const h = inspect(), t = clock(), lag = Math.max(0, t - run.lastSample - 500);
    run.lastSample = t;
    if (h.temperature != null) run.peakTemperatureC = Math.max(run.peakTemperatureC ?? h.temperature, h.temperature);
    const view = publicRun(run);
    run.samples.push({ elapsedMs: view.elapsedMs, hashesPerSecond: view.hashesPerSecond, eventLoopDelayMs: Math.round(lag), temperatureC: h.temperature });
    // 20 seconds, 500 ms interval; bound even under test clocks.
    if (run.samples.length > 40) run.samples.shift();
    const problem = gate(h);
    if (problem || lag >= 150 || h.maxThreads < run.threads)
      stopRun(run, 'aborted', problem || (lag >= 150 ? 'Event loop delay exceeded 150 ms.' : 'CPU capacity changed.'));
  }
  async function start(body, audit) {
    const h = inspect(), reason = gate(h);
    if (reason) deny('FEATURE_DISABLED', reason);
    if (active || clock() < nextStart) deny('CONFLICT', 'A test is running or cooling down.');
    if (body?.confirmation !== 'start local stress test' || body?.nonce !== nonce ||
        !DURATIONS.includes(body?.durationSeconds) || !Number.isInteger(body?.threads) ||
        body.threads < 1 || body.threads > h.maxThreads || ![25, 50, 75].includes(body?.dutyPercent))
      deny('VALIDATION_ERROR', 'Confirm a supported local test with the current instance challenge.');
    nonce = randomUUID();
    const run = { id: randomUUID(), started: clock(), startedAt: new Date(now()).toISOString(),
      durationMs: body.durationSeconds * 1000, threads: body.threads, duty: body.dutyPercent,
      state: 'starting', reason: null, slots: [], samples: [], peakTemperatureC: h.temperature };
    active = run;
    run.deadline = setTimeout(() => stopRun(run, 'aborted', 'Audit confirmation timed out.'), 3000);
    run.deadline.unref?.();
    try {
      await audit({ id: run.id, durationSeconds: body.durationSeconds, threads: run.threads, dutyPercent: run.duty });
      if (active !== run || run.state !== 'starting') deny('CONFLICT', 'The test was cancelled.');
      const current = inspect(), problem = gate(current);
      if (problem || current.maxThreads < run.threads) deny('FEATURE_DISABLED', problem || 'CPU capacity changed.');
      clearTimeout(run.deadline);
      run.started = run.lastSample = clock();
      run.startedAt = new Date(now()).toISOString();
      run.state = 'running';
      for (let i = 0; i < run.threads; i++) {
        const worker = spawn({ durationMs: run.durationMs, deadlineMs: run.started + run.durationMs, busyMs: run.duty });
        const slot = { worker, operations: 0, exited: false };
        run.slots.push(slot);
        worker.on('message', data => {
          if (Number.isSafeInteger(data?.operations) && data.operations >= slot.operations) slot.operations = data.operations;
        });
        worker.once('error', () => stopRun(run, 'failed', 'A benchmark worker failed.'));
        worker.once('exit', code => {
          slot.exited = true;
          if (code !== 0 && run.state === 'running') stopRun(run, 'failed', 'A benchmark worker exited unexpectedly.');
          if (run.slots.every(s => s.exited) && active === run)
            finish(run, run.stopState || 'completed', run.reason);
        });
      }
      run.timer = setInterval(() => sample(run), 500); run.timer.unref?.();
      run.deadline = setTimeout(() => stopRun(run, 'aborted', 'Worker exceeded its deadline.'), run.durationMs + 1500);
      run.deadline.unref?.();
      return status();
    } catch (error) {
      if (active === run) stopRun(run, 'failed', 'Test did not start or could not continue.');
      throw error;
    }
  }
  function stop(id) {
    if (!active || active.id !== id) deny('CONFLICT', 'No matching active test on this instance.');
    stopRun(active, 'stopped', 'Stopped by administrator.');
    return status();
  }
  function close() { closed = true; if (active) stopRun(active, 'aborted', 'Backend is shutting down.'); }
  return { status, start, stop, close };
}
module.exports = { createStressController, temperature, headroom };
