'use strict';

const { performance } = require('node:perf_hooks');
const jobs = require('./jobs');

const INTERVAL_MS = 10000;
const MAX_SAMPLES = 1440;
const DEFAULT_SAMPLES = 120;

// Per-process, fixed-size history. No request attribution, route names,
// messages, IPs, environment variables, secrets, or DB queries.
function createSampler({ intervalMs = INTERVAL_MS, capacity = DEFAULT_SAMPLES, monotonic = () => performance.now(),
  wall = () => Date.now(), cpu = () => process.cpuUsage(), memory = () => process.memoryUsage(),
  elu = () => performance.eventLoopUtilization(), jobState = () => jobs.runtimeSnapshot(),
  setTimer = setInterval, clearTimer = clearInterval } = {}) {
  if (!Number.isSafeInteger(capacity) || capacity < 1 || capacity > MAX_SAMPLES ||
      !Number.isSafeInteger(intervalMs) || intervalMs < 1000 || intervalMs > 300000) throw new RangeError('invalid resource history budget');
  const ring = Array(capacity);
  let cursor = 0, count = 0, timer = null, previous = null;
  function collect() {
    const clock = monotonic(), usage = cpu(), loop = elu(), mem = memory(), work = jobState();
    const elapsed = previous ? clock - previous.clock : 0;
    const cpuMicros = previous ? usage.user + usage.system - previous.usage.user - previous.usage.system : 0;
    const active = previous ? loop.active - previous.loop.active : 0;
    const idle = previous ? loop.idle - previous.loop.idle : 0;
    const sample = {
      timestamp: new Date(wall()).toISOString(),
      intervalMs: elapsed > 0 ? Math.round(elapsed) : null,
      // 100% is one logical CPU; multi-threaded process values may exceed it.
      cpuOneCorePercent: elapsed > 0 && cpuMicros >= 0 ? Math.round(cpuMicros / (elapsed * 10) * 100) / 100 : null,
      eventLoopUtilization: active >= 0 && idle >= 0 && active + idle > 0 ? active / (active + idle) : null,
      rssBytes: mem.rss, heapUsedBytes: mem.heapUsed, externalBytes: mem.external,
      workers: work.workers, activeJobs: work.active, idleWorkers: work.waiting,
      cpuThreads: work.cpuThreads?.workerCount || 0, cpuThreadsActive: work.cpuThreads?.active || 0,
      cpuThreadsQueued: work.cpuThreads?.queued || 0,
      claimQueries: work.counters.claimQueries, emptyPolls: work.counters.emptyPolls,
      claimErrors: work.counters.claimErrors, completedJobs: work.counters.completed,
      retriesOrFailures: work.counters.retriesOrFailures,
    };
    previous = { clock, usage, loop };
    ring[cursor] = sample; cursor = (cursor + 1) % capacity; count = Math.min(capacity, count + 1);
    return sample;
  }
  return {
    start() {
      if (timer !== null) return;
      collect(); timer = setTimer(collect, intervalMs); timer.unref?.();
    },
    stop() {
      if (timer !== null) clearTimer(timer);
      timer = null; previous = null; cursor = count = 0; ring.fill(undefined);
    },
    snapshot() {
      const first = (cursor - count + capacity) % capacity;
      return { intervalMs, capacity, running: timer !== null, sampleCount: count, runtime: jobState(),
        history: Array.from({length:count}, (_,index) => ({...ring[(first + index) % capacity]})) };
    },
  };
}

let sampler;
function start(policy) {
  if(sampler)throw new Error('Resource sampler already configured');
  sampler=createSampler({intervalMs:policy.metricsIntervalMs,capacity:policy.metricsHistorySamples});
  if(policy.metricsEnabled)sampler.start();
}
function snapshot(){return sampler?.snapshot() || {running:false,capacity:0,intervalMs:null,sampleCount:0,history:[],runtime:jobs.runtimeSnapshot()};}
function stop(){sampler?.stop();sampler=undefined;}
module.exports = { createSampler, start, snapshot, stop, INTERVAL_MS, MAX_SAMPLES };
