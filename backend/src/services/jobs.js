// Native background job system.
//
// Jobs are durable rows: a job is claimed by exactly one worker, runs to
// completion or failure, and is retried with backoff until it succeeds or
// exhausts its attempts. A restarted or crashed worker never silently loses
// durable work, and two workers never process the same job.
//
// Concurrency is bounded: a fixed pool claims jobs from the database, never
// one worker per request. The selected resource profile supplies the auto
// count, worker/kind caps and idle poll budget.
//
// Lifecycle of one job:
//
//   pending -> running -> done
//   pending -> running -> pending (retry, run_after pushed into the future)
//   pending -> running -> failed (exhausted attempts: dead letter)
//
// A failed job that still has attempts left is reset to pending with its
// backoff doubled (plus jitter), so a transient outage self-heals instead of
// hammering a failing target.

const db = require('../db');
const { now, uuid } = require('../util');
const budget = require('./runtime-budget');
const {performance} = require('node:perf_hooks');
const cpuExecutor = require('./cpu-executor');

const POLL_MS = 1000;
const MAX_BACKOFF_MS = 60 * 60 * 1000; // cap exponential backoff at an hour

// Job type -> handler. Registered at boot by the services that own each kind.
// A handler receives the parsed payload and must not throw for a job that is
// merely invalid - it returns normally and lets the job be marked done, or
// throws to trigger the retry path.
const handlers = new Map();
// Concurrency limit per kind, so one expensive job type cannot starve the rest.
const kindLimits = new Map();
const kindRunning = new Map();

// One claimed job at a time per worker slot.
let workers = [];
let stopping = false;
let started = false;
let stopPending;

// A boot-time policy. Direct configuration queries still reflect the
// operator's saved settings; running workers use the immutable boot snapshot.
let runtimeConfig;
let claimTail = Promise.resolve();
let wakeVersion = 0;
let nextClaimAt = 0;
let claimFailureUntil = 0;
let claimFailureStreak = 0;
let wakeClaimThrottle = null;
const sleepers = new Set();
const counters = { claimQueries: 0, claimed: 0, emptyPolls: 0, claimErrors: 0, completed: 0, retriesOrFailures: 0 };
function configureRuntime() {
  if (started) throw new Error('Cannot change a running job budget');
  runtimeConfig = budget.configured();
  const pool = db.connectionLimit();
  if (pool) {
    const policy = runtimeConfig.policy;
    const workers = Math.max(1, Math.min(policy.workers, Math.floor(pool / 2)));
    runtimeConfig = { ...runtimeConfig, policy: Object.freeze({ ...policy, workers,
      perKind: Math.min(policy.perKind, workers), claimRate: Math.min(policy.claimRate, pool * 10) }) };
  }
  return runtimeConfig;
}
function currentPolicy() { return (runtimeConfig || configureRuntime()).policy; }
function defaultWorkerCount() { return budget.configured().policy.workers; }
function defaultConcurrency() { return budget.configured().policy.perKind; }
function backfillsEnabled() { return currentPolicy().optionalBackfills; }
function kindLimit(kind) {
  const policy=currentPolicy();
  const configuredKind = kind==='continuum_deliver'?policy.federationDeliveryConcurrency
    : kind==='continuum_inbound_process'?policy.federationInboundConcurrency
    : kind==='embed_backfill'?policy.embedBackfillConcurrency:null;
  return Math.min(policy.perKind, configuredKind || kindLimits.get(kind) || policy.perKind);
}
function awaitClaimRate() {
  const remaining = nextClaimAt - performance.now();
  if (remaining <= 0 || stopping) return Promise.resolve();
  return new Promise(resolve => {
    const finish = () => { clearTimeout(timer);wakeClaimThrottle=null;resolve(); };
    const timer=setTimeout(finish, Math.ceil(remaining));
    wakeClaimThrottle=finish;
  });
}
function wake() {
  wakeVersion++;
  for (const resolve of [...sleepers]) resolve();
}
function waitForWork(ms, observed) {
  if (stopping || observed !== wakeVersion) return Promise.resolve();
  return new Promise(resolve => {
    const finish = () => { clearTimeout(timer); sleepers.delete(finish); resolve(); };
    const timer = setTimeout(finish, ms);
    sleepers.add(finish);
  });
}
function runtimeSnapshot() {
  const { host, policy, requestedWorkers, requestedConcurrency } = runtimeConfig || configureRuntime();
  let active = 0; for (const count of kindRunning.values()) active += count;
  return { host, policy, requestedWorkers, requestedConcurrency, started, workers: workers.length, active, cpuThreads:cpuExecutor.snapshot(),
    waiting: sleepers.size, counters: { ...counters } };
}

function isoPlusMs(ms) { return new Date(Date.now() + ms).toISOString(); }

// Claim the next due job, atomically. Returns null when nothing is due.
// The UPDATE re-checks status, so two workers racing on the same row leave
// exactly one claimant; the other abandons and tries again.
// `attempts` is not touched here: it is counted when the job finishes, so the
// number the handler sees is the number of *finished* attempts so far.
async function claimJob(excluded) {
  counters.claimQueries++;
  const nowIso = now();
  const row = await db.transaction(async (conn) => {
    const candidate = await conn.get(
      'SELECT id, kind, payload, attempts, max_attempts, backoff_ms FROM jobs ' +
      'WHERE status = ? AND run_after <= ?' +
      (excluded.length ? ' AND kind NOT IN (' + excluded.map(() => '?').join(',') + ')' : '') +
      ' ORDER BY run_after ASC, id ASC LIMIT 1',
      ['pending', nowIso, ...excluded]
    );
    if (!candidate) return null;
    const res = await conn.run(
      'UPDATE jobs SET status = ?, updated_at = ? WHERE id = ? AND status = ?',
      ['running', nowIso, candidate.id, 'pending']
    );
    if (res.changes !== 1) return null;
    return candidate;
  });
  return row;
}

async function markDone(id, job) {
  await db.run(
    'UPDATE jobs SET status = ?, attempts = ?, error = NULL, updated_at = ? WHERE id = ?',
    ['done', job.attempts + 1, now(), id]
  );
}

async function markFailed(id, job, message) {
  const used = job.attempts + 1;
  const maxAttempts = job.max_attempts;
  if (used < maxAttempts) {
    let backoff = job.backoff_ms * 2;
    if (backoff > MAX_BACKOFF_MS) backoff = MAX_BACKOFF_MS;
    const jitter = Math.floor(Math.random() * backoff / 2);
    await db.run(
      'UPDATE jobs SET status = ?, attempts = ?, backoff_ms = ?, run_after = ?, updated_at = ? WHERE id = ?',
      ['pending', used, backoff, isoPlusMs(backoff + jitter), now(), id]
    );
  } else {
    await db.run(
      'UPDATE jobs SET status = ?, attempts = ?, error = ?, updated_at = ? WHERE id = ?',
      ['failed', used, String(message || 'job failed').slice(0, 2000), now(), id]
    );
  }
}

// Serialize the short local claim/reservation step so several slots do not
// all claim the oldest saturated kind before any can record its reservation.
// The database compare-and-update still owns cross-process row uniqueness.
async function claimRunnable() {
  const prior = claimTail;
  let release;
  claimTail = new Promise(resolve => { release = resolve; });
  try {
    await prior;
    if (stopping) return null;
    if (performance.now() < claimFailureUntil) return null;
    await awaitClaimRate();
    if (stopping) return null;
    nextClaimAt=performance.now()+1000/currentPolicy().claimRate;
    const excluded = [...new Set([
      ...(!backfillsEnabled() ? budget.BACKFILLS : []),
      ...[...kindRunning].filter(([kind, count]) => count >= kindLimit(kind)).map(([kind]) => kind),
    ])];
    let job;
    try {
      job = await claimJob(excluded);
      claimFailureStreak = 0;
      claimFailureUntil = 0;
    } catch (error) {
      // Shared backoff, not 48 independent retries. No wake or enqueue can
      // bypass the cooldown while the connection account is saturated.
      claimFailureStreak++;
      claimFailureUntil = performance.now() + Math.min(30000, 1000 * 2 ** Math.min(5, claimFailureStreak));
      throw error;
    }
    if (job) {
      counters.claimed++;
      kindRunning.set(job.kind, (kindRunning.get(job.kind) || 0) + 1);
    }
    return job;
  } finally { release(); }
}
function releaseKind(kind) {
  const remaining = Math.max(0, (kindRunning.get(kind) || 1) - 1);
  if (!remaining && !handlers.has(kind)) kindRunning.delete(kind);
  else kindRunning.set(kind, remaining);
  wake();
}

async function worker(slot) {
  let idleMs = currentPolicy().idleMinMs;
  while (!stopping) {
    const observed = wakeVersion;
    let job;
    try { job = await claimRunnable(); }
    catch (e) {
      counters.claimErrors++;
      console.warn('[jobs] claim failed: ' + (e && e.message));
      await waitForWork(currentPolicy().idleMaxMs, observed);
      continue;
    }
    if (!job) {
      counters.emptyPolls++;
      await waitForWork(idleMs, observed);
      idleMs = Math.min(currentPolicy().idleMaxMs, idleMs * 2);
      continue;
    }
    idleMs = currentPolicy().idleMinMs;
    try {
      if (stopping) {
        // The claim was already in flight; this job has not started yet.
        await db.run(
          'UPDATE jobs SET status = ?, updated_at = ? WHERE id = ? AND status = ?',
          ['pending', now(), job.id, 'running']
        );
        return;
      }
      const handler = handlers.get(job.kind);
      try {
        if (!handler) throw new Error('no handler registered for job kind "' + job.kind + '"');
        await handler(JSON.parse(job.payload || '{}'));
        await markDone(job.id, job);
        counters.completed++;
      } catch (e) {
        await markFailed(job.id, job, e && e.message);
        counters.retriesOrFailures++;
      }
    } finally { releaseKind(job.kind); }
  }
}

// Register a job type. opts.concurrency caps how many of this kind run at once
// across the whole pool; opts.maxAttempts and opts.backoffMs shape retries.
function register(kind, handler, opts = {}) {
  if (handlers.has(kind)) throw new Error('job kind already registered: ' + kind);
  if (opts.concurrency !== undefined && (!Number.isSafeInteger(opts.concurrency) || opts.concurrency < 1)) throw new RangeError('invalid per-kind job concurrency');
  handlers.set(kind, handler);
  kindLimits.set(kind, opts.concurrency || null);
  kindRunning.set(kind, 0);
}

// Insert a job and return its id. runAfterMs delays the first attempt.
async function enqueue(kind, payload, opts = {}) {
  const id = opts.id || uuid();
  const runAfter = opts.runAfterMs != null
    ? isoPlusMs(opts.runAfterMs)
    : now();
  await db.run(
    'INSERT INTO jobs (id, kind, payload, status, attempts, max_attempts, backoff_ms, run_after, created_at, updated_at) ' +
    'VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    [
      id, kind, JSON.stringify(payload || {}), 'pending',
      0, opts.maxAttempts || 5, opts.backoffMs || 1000,
      runAfter, now(), now()
    ]
  );
  if (opts.runAfterMs == null || opts.runAfterMs <= 0) wake();
  return id;
}

// Stats for the admin dashboard and health checks.
async function stats() {
  const rows = await db.all(
    'SELECT status, COUNT(*) AS n FROM jobs GROUP BY status'
  );
  const out = {};
  for (const r of rows) out[r.status] = r.n;
  return { workers: workers.length, byStatus: out, kinds: [...handlers.keys()] };
}

function startedFlag() { return started; }

async function start() {
  if (started) return;
  if (!runtimeConfig) configureRuntime();
  started = true;
  nextClaimAt=0;
  claimFailureUntil=0;
  claimFailureStreak=0;
  const count = currentPolicy().workers;
  workers = [];
  for (let i = 0; i < count; i++) {
    const p = (async () => { await worker(i); })();
    workers.push(p);
  }
  console.log('[info] job system started: ' + count + ' worker(s)');
}

async function stop() {
  if (stopPending) return stopPending;
  if (!started) return;
  stopping = true;
  wake();
  wakeClaimThrottle?.();
  stopPending = Promise.allSettled(workers).then(results => {
    workers = [];
    started = false;
    stopping = false;
    stopPending = undefined;
    const failure = results.find(result => result.status === 'rejected');
    if (failure) throw failure.reason;
  });
  return stopPending;
}

module.exports = {
  register,
  enqueue,
  start,
  stop,
  stats,
  started: startedFlag,
  configureRuntime,
  runtimeSnapshot,
  backfillsEnabled,
  currentPolicy,
  defaultWorkerCount,
  defaultConcurrency,
  POLL_MS,
};
