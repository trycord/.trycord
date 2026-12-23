'use strict';

const os = require('node:os');
const fs = require('node:fs');
const path = require('node:path');

const PROFILES = Object.freeze({
  feather: Object.freeze({ autoCap: 1, workerCap: 1, kindCap: 1, idleMinMs: 1000, idleMaxMs: 8000, backfills: false, claimRate: 10, searchBatch: 100, embedBatch: 10, autoThreads: 1 }),
  core: Object.freeze({ autoCap: 8, workerCap: 256, kindCap: 256, idleMinMs: 1000, idleMaxMs: 1000, backfills: true, claimRate: 200, searchBatch: 500, embedBatch: 25, autoThreads: 8 }),
  performance: Object.freeze({ autoCap: 32, workerCap: 256, kindCap: 256, idleMinMs: 500, idleMaxMs: 1000, backfills: true, claimRate: 1000, searchBatch: 1000, embedBatch: 50, autoThreads: 32 }),
});
const BACKFILLS = Object.freeze(['search_backfill', 'embed_backfill']);

function cpuQuota(read = file => fs.readFileSync(file, 'utf8')) {
  const limits = [];
  function readText(file) { try { return String(read(file)).trim(); } catch { return ''; } }
  function consider(quota, period) {
    if (/^\d+$/.test(quota) && /^\d+$/.test(period) && Number(quota) > 0 && Number(period) > 0) limits.push(Number(quota) / Number(period));
  }
  // Common Linux cgroup mounts. Use the tightest visible ancestor quota;
  // missing or custom mount layouts are unknown, not an unrestricted claim.
  const entries = readText('/proc/self/cgroup').split('\n');
  for (const entry of entries) {
    const match = /^(\d+):([^:]*):(\/[^\n]*)$/.exec(entry);
    if (!match) continue;
    const relative = match[3].split('/').filter(Boolean);
    if (relative.length > 32 || relative.some(part => part === '.' || part === '..')) continue;
    const mounts = match[1] === '0' && match[2] === '' ? ['/sys/fs/cgroup']
      : match[2].split(',').includes('cpu') ? ['/sys/fs/cgroup/cpu', '/sys/fs/cgroup/cpu,cpuacct'] : [];
    for (const mount of mounts) {
      for (let depth = relative.length; depth >= 0; depth--) {
        const dir = path.join(mount, ...relative.slice(0, depth));
        if (match[1] === '0') {
          const [quota, period] = readText(path.join(dir, 'cpu.max')).split(/\s+/);
          consider(quota || '', period || '');
        } else {
          consider(readText(path.join(dir, 'cpu.cfs_quota_us')), readText(path.join(dir, 'cpu.cfs_period_us')));
        }
      }
    }
  }
  return limits.length ? Math.min(...limits) : null;
}

function hardware() {
  const availableCpuCount = Math.max(1, os.availableParallelism?.() || os.cpus().length || 1);
  const cgroupCpuQuota = process.platform === 'linux' ? cpuQuota() : null;
  const constrainedMemoryBytes = process.constrainedMemory?.() || null;
  return { availableCpuCount, cgroupCpuQuota, constrainedMemoryBytes, visibleMemoryBytes: constrainedMemoryBytes || os.totalmem(),
    effectiveCpuCount: Math.max(1, Math.floor(Math.min(availableCpuCount, cgroupCpuQuota ?? availableCpuCount))) };
}
function positive(value, bound, fallback) {
  const n = Number(value);
  return Number.isSafeInteger(n) && n > 0 ? Math.min(n, bound) : fallback;
}

function calculate({ profile, workerCount, concurrentJobs, optionalBackfills, effectiveCpuCount, visibleMemoryBytes = 512 * 1048576,
  claimRate, idleMinMs, idleMaxMs, searchBatch, searchDelayMs, embedBatch, embedIntervalMs,
  federationDelivery, federationInbound, embedConcurrency, multithreading = false, threadCount, threadHeapMb,
  threadQueueMax, threadIdleMs, metricsEnabled = true, metricsIntervalMs, metricsHistorySamples }) {
  // A single API process; async slots are separate from physical CPU threads.
  if (!Object.hasOwn(PROFILES, profile)) throw new Error('Unsupported runtime resource profile');
  const spec = PROFILES[profile];
  if (!['auto','on','off'].includes(optionalBackfills)) throw new Error('Unsupported optional backfill policy');
  const auto = Math.min(spec.autoCap, Math.max(1, Math.floor(effectiveCpuCount / 2)));
  const workers = positive(workerCount, spec.workerCap, auto);
  const perKind = Math.min(workers, positive(concurrentJobs, spec.kindCap, 4));
  const idleMin = Math.max(100, positive(idleMinMs, 30000, spec.idleMinMs));
  const idleMax = Math.max(idleMin, positive(idleMaxMs, 60000, spec.idleMaxMs));
  const heapMb = Math.max(16, positive(threadHeapMb, 256, 48));
  // Conservative budgeting, not a hard process RSS guarantee: reserve 256 MiB
  // for API, DB caches etc. Estimate per-thread heap + 80 MiB other memory.
  const availableMiB = Math.floor(visibleMemoryBytes / 1048576);
  const memoryThreadCap = Math.max(0, Math.floor((availableMiB - 256) / (heapMb + 80)));
  const threadCap = Math.max(0, Math.min(128, Math.max(1,effectiveCpuCount - 1), memoryThreadCap, profile === 'feather' ? 1 : 128));
  const threads = multithreading && threadCap ? positive(threadCount, threadCap, Math.min(threadCap, spec.autoThreads)) : 0;
  return Object.freeze({ profile, workers, perKind, idleMinMs: idleMin, idleMaxMs: idleMax,
    claimRate: positive(claimRate, 2000, spec.claimRate),
    optionalBackfills: optionalBackfills === 'auto' ? spec.backfills : optionalBackfills === 'on',
    searchBackfillBatch: positive(searchBatch,5000,spec.searchBatch),
    searchBackfillDelayMs: Math.max(500,positive(searchDelayMs,60000,5000)),
    embedBackfillBatch: positive(embedBatch,500,spec.embedBatch),
    embedBackfillIntervalMs: Math.max(60000,positive(embedIntervalMs,86400000,3600000)),
    federationDeliveryConcurrency: Math.min(perKind,positive(federationDelivery,256,4)),
    federationInboundConcurrency: Math.min(perKind,positive(federationInbound,256,2)),
    embedBackfillConcurrency: Math.min(perKind,positive(embedConcurrency,256,4)),
    multithreadingRequested: !!multithreading, cpuThreads: threads, cpuThreadCap: threadCap, cpuThreadHeapMb: heapMb,
    cpuThreadQueueMax: positive(threadQueueMax,256,32),
    cpuThreadIdleMs: Math.max(1000,positive(threadIdleMs,600000,30000)),
    metricsEnabled: !!metricsEnabled,
    metricsIntervalMs: Math.max(1000,positive(metricsIntervalMs,300000,10000)),
    metricsHistorySamples: positive(metricsHistorySamples,1440,120),
  });
}

function bool(value) { return value === true || /^(true|on|1|yes)$/i.test(String(value)); }
function configured() {
  const settings = require('./settings');
  const loaded = settings.isLoaded();
  const read = (key, env, fallback) => loaded ? settings.get(key) : (process.env[env] || fallback);
  const host = hardware();
  const requestedWorkers = read('cpu.worker_count','JOBS_WORKERS',0);
  const requestedConcurrency = read('cpu.concurrent_jobs','JOBS_CONCURRENT_JOBS', Number(process.env.TRYCORD_CONCURRENT_JOBS) || 4);
  const policy = calculate({
    profile: read('cpu.runtime_profile','TRYCORD_RESOURCE_PROFILE','core'),
    workerCount: requestedWorkers,
    concurrentJobs: requestedConcurrency,
    optionalBackfills: read('cpu.optional_backfills','TRYCORD_OPTIONAL_BACKFILLS','auto'),
    effectiveCpuCount: host.effectiveCpuCount, visibleMemoryBytes:host.visibleMemoryBytes,
    claimRate:read('cpu.claim_rate','TRYCORD_CLAIM_RATE',0),
    idleMinMs:read('cpu.idle_poll_min_ms','TRYCORD_IDLE_POLL_MIN_MS',0),
    idleMaxMs:read('cpu.idle_poll_max_ms','TRYCORD_IDLE_POLL_MAX_MS',0),
    searchBatch:read('cpu.search_backfill_batch','TRYCORD_SEARCH_BACKFILL_BATCH',0),
    searchDelayMs:read('cpu.search_backfill_delay_ms','TRYCORD_SEARCH_BACKFILL_DELAY_MS',5000),
    embedBatch:read('cpu.embed_backfill_batch','TRYCORD_EMBED_BACKFILL_BATCH',0),
    embedIntervalMs:read('cpu.embed_backfill_interval_ms','TRYCORD_EMBED_BACKFILL_INTERVAL_MS',3600000),
    federationDelivery:read('cpu.federation_delivery_concurrency','TRYCORD_FEDERATION_DELIVERY_CONCURRENCY',4),
    federationInbound:read('cpu.federation_inbound_concurrency','TRYCORD_FEDERATION_INBOUND_CONCURRENCY',2),
    embedConcurrency:read('cpu.embed_backfill_concurrency','TRYCORD_EMBED_BACKFILL_CONCURRENCY',4),
    multithreading:bool(read('cpu.multithreading','TRYCORD_MULTITHREADING',false)),
    threadCount:read('cpu.thread_count','TRYCORD_CPU_THREADS',0),
    threadHeapMb:read('cpu.thread_heap_mb','TRYCORD_THREAD_HEAP_MB',48),
    threadQueueMax:read('cpu.thread_queue_max','TRYCORD_THREAD_QUEUE_MAX',32),
    threadIdleMs:read('cpu.thread_idle_ms','TRYCORD_THREAD_IDLE_MS',30000),
    metricsEnabled:bool(read('cpu.metrics_enabled','TRYCORD_RESOURCE_METRICS',true)),
    metricsIntervalMs:read('cpu.metrics_interval_ms','TRYCORD_METRICS_INTERVAL_MS',10000),
    metricsHistorySamples:read('cpu.metrics_history_samples','TRYCORD_METRICS_HISTORY_SAMPLES',120),
  });
  return { host, policy, requestedWorkers: Number(requestedWorkers), requestedConcurrency: Number(requestedConcurrency) };
}
module.exports = { PROFILES, BACKFILLS, cpuQuota, calculate, configured, hardware };
