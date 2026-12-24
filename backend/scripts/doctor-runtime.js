#!/usr/bin/env node
'use strict';

// Linux-only, read-only host diagnosis. Never invoke PM2 (its CLI can start a
// daemon), load a checkout's code/.env, read /proc/*/environ, or query the DB.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawnSync } = require('node:child_process');
const { parseArgs } = require('node:util');
const { createHash } = require('node:crypto');

const BACKEND = path.resolve(__dirname, '..');
const MAX_SOURCE = 1024 * 1024;
const NAME = /^trycord(?:-api)?-\d+\.pid$/;
const pidNumber = value => /^\d{1,9}$/.test(String(value)) && Number(value) > 1 ? Number(value) : null;

function migrationSource(source) {
  // Static source declaration only. Reject an unknown layout rather than
  // requiring arbitrary code or pretending to know the loaded process state.
  const table = source.match(/^const MIGRATIONS = \[\n([\s\S]*?)^\];\s*$/m);
  if (!table || !/^const LATEST_VERSION = MIGRATIONS\.reduce\(\(max, m\) => Math\.max\(max, m\.version\), 0\);$/m.test(source)) return null;
  const entries = [...table[1].matchAll(/^    version: (\d+),\s*$/gm)].map(m => Number(m[1]));
  const keys = new Set(entries), max = Math.max(0, ...entries);
  if (!max || max > 10000 || keys.size !== entries.length || max !== keys.size || !keys.has(1)) return null;
  // Enforce known table structure: each top-level literal starts with exactly
  // one version field. Unexpected computed or extra entry shapes fail closed.
  if ((table[1].match(/^  \{\n/gm) || []).length !== entries.length) return null;
  return max;
}

function readBounded(file, max = MAX_SOURCE) {
  const stat = fs.statSync(file);
  if (!stat.isFile() || stat.size > max) throw new Error('unreadable');
  const fd = fs.openSync(file, 'r');
  try {
    const bytes = Buffer.alloc(max + 1);
    let offset = 0, n;
    while (offset <= max && (n = fs.readSync(fd, bytes, offset, max + 1 - offset, null))) offset += n;
    if (offset > max) throw new Error('oversize');
    return bytes.subarray(0, offset);
  } finally { fs.closeSync(fd); }
}

function checkout(dir) {
  let backend;
  try { backend = fs.realpathSync(dir); } catch { return { backend: path.resolve(dir), result: 'missing-checkout' }; }
  try {
    const migrationFile = path.join(backend, 'src/db/migrations.js');
    const source = readBounded(migrationFile);
    const migrationCeiling = migrationSource(source.toString('utf8'));
    const proc = spawnSync('git', ['-C', backend, 'rev-parse', '--verify', 'HEAD'], {
      env: { PATH: process.env.PATH || '/usr/bin:/bin', GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null', GIT_OPTIONAL_LOCKS: '0' },
      encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 2000, maxBuffer: 1024,
    });
    const commit = proc.status === 0 && /^[a-f0-9]{40,64}$/.test(proc.stdout.trim()) ? proc.stdout.trim() : null;
    return {
      backend, result: migrationCeiling === null ? 'unrecognized-migration-source' : 'source-inspected',
      commit, migrationCeiling, migrationSourceSha256: createHash('sha256').update(source).digest('hex'),
      migrationMtimeMs: fs.statSync(migrationFile).mtimeMs,
    };
  } catch { return { backend, result: 'migration-source-unavailable' }; }
}

function processStart(pid) {
  // /proc stat's comm field may contain spaces and parentheses.
  const stat = readBounded('/proc/' + pid + '/stat', 4096).toString('utf8');
  const parts = stat.slice(stat.lastIndexOf(')') + 2).trim().split(/\s+/);
  const ticks = Number(parts[19]), parent = Number(parts[1]);
  if (!Number.isSafeInteger(ticks) || ticks < 0 || !Number.isSafeInteger(parent)) throw new Error('invalid process');
  return { ticks, parent };
}

function startedAt(ticks) {
  try {
    const boot = Number(readBounded('/proc/stat', 65536).toString('utf8').match(/^btime (\d+)$/m)?.[1]);
    const result = spawnSync('getconf', ['CLK_TCK'], { env: { PATH: process.env.PATH || '/usr/bin:/bin' },
      encoding: 'utf8', timeout: 1000, stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 128 });
    const clock = Number(result.stdout?.trim());
    if (Number.isSafeInteger(boot) && boot > 0 && Number.isFinite(clock) && clock > 0) return boot * 1000 + ticks * 1000 / clock;
  } catch {}
  return null;
}

function inspectPid(pid, name) {
  try {
    const before = processStart(pid);
    const cwd = fs.realpathSync('/proc/' + pid + '/cwd');
    const exe = fs.realpathSync('/proc/' + pid + '/exe');
    if (!/^node(?:js)?(?: \(deleted\))?$/.test(path.basename(exe))) return { pid, name, result: 'not-node-process' };
    const argv = readBounded('/proc/' + pid + '/cmdline', 65536).toString('utf8').split('\0');
    // PM2 typically rewrites argv[0] to "node /.../src/server.js"; direct
    // fork mode may preserve separated argv. Do not return arbitrary argv.
    let script = argv[0].match(/^node (.+\/src\/server\.js)$/)?.[1];
    if (!script && /^(?:.*\/)?node(?:js)?$/.test(argv[0]) && /^(?:.*\/)?src\/server\.js$/.test(argv[1] || '')) script = argv[1];
    if (!script) return { pid, name, result: 'script-unverified' };
    const actualScript = fs.realpathSync(path.resolve(cwd, script));
    const serviceBackend = path.dirname(path.dirname(actualScript));
    if (path.basename(actualScript) !== 'server.js' || path.basename(path.dirname(actualScript)) !== 'src') return { pid, name, result: 'script-unverified' };
    const uid = Number(readBounded('/proc/' + pid + '/status', 65536).toString('utf8').match(/^Uid:\s+(\d+)/m)?.[1]);
    let supervisor = 'unknown';
    try {
      const comm = readBounded('/proc/' + before.parent + '/comm', 4096).toString('utf8').trim();
      supervisor = /^PM2(?:\s|$)/.test(comm) ? 'pm2' : 'other';
    } catch {}
    const source = checkout(serviceBackend), startedAtMs = startedAt(before.ticks);
    const after = processStart(pid);
    if (before.ticks !== after.ticks || before.parent !== after.parent) return { pid, name, result: 'process-changed-during-inspection' };
    const sourceChangedAfterStart = startedAtMs === null || source.migrationMtimeMs === undefined ? null : source.migrationMtimeMs > startedAtMs + 1000;
    return { pid, name, result: 'source-inspected', script: actualScript, cwd,
      userId: Number.isSafeInteger(uid) ? uid : null, supervisorPid: before.parent, supervisor,
      startedAtMs, sourceChangedAfterStart, source };
  } catch { return { pid, name, result: 'process-unavailable' }; }
}

function runtimeCheck({ expectedBackend = BACKEND, candidates = [], pm2Home = process.env.PM2_HOME || path.join(os.homedir(), '.pm2'), pid = null, schemaFloor = null } = {}) {
  if (process.platform !== 'linux') return { result: 'linux-runtime-inspection-unavailable' };
  const expected = checkout(expectedBackend);
  const defaultCandidates = [path.join(os.homedir(), '.trycord/backend'), path.join(os.homedir(), 'trycord/.trycord/backend')];
  const otherCheckouts = [...new Set([...candidates, ...defaultCandidates].map(dir => path.resolve(dir)))].map(checkout).filter(c => c.backend !== expected.backend && (c.result !== 'missing-checkout' || candidates.map(x => path.resolve(x)).includes(c.backend)));
  const registered = new Map();
  let pidFilesState = 'read';
  try {
    const entries = fs.readdirSync(path.join(pm2Home, 'pids')).filter(n => NAME.test(n));
    for (const file of entries) {
      try {
        const n = pidNumber(readBounded(path.join(pm2Home, 'pids', file), 64).toString('utf8').trim());
        if (n) registered.set(n, file.replace(/-\d+\.pid$/, ''));
      } catch {}
    }
  } catch { pidFilesState = 'unavailable'; }
  if (pid) registered.set(pid, registered.get(pid) || 'explicit-pid');
  const processes = [...registered].map(([n, name]) => inspectPid(n, name));
  const live = processes.filter(p => p.result === 'source-inspected');
  const evidence = { expected, otherCheckouts, processes, pidFilesState, schemaFloor,
    scope: 'on-disk checkout and process identity only; no database read or proof of loaded module bytes' };
  if (expected.result !== 'source-inspected') return { result: 'expected-checkout-unverified', ...evidence };
  if (schemaFloor !== null && expected.migrationCeiling < schemaFloor) return { result: 'expected-schema-too-old', ...evidence };
  if (live.length !== 1) return { result: live.length > 1 ? 'multiple-live-api-processes' : 'live-api-process-unverified', ...evidence };
  if (processes.some(p => p.result !== 'source-inspected' && p.result !== 'process-unavailable')) return { result: 'ambiguous-pid-registration', ...evidence };
  const active = live[0];
  if (active.name !== 'explicit-pid' && active.supervisor !== 'pm2') return { result: 'pm2-supervisor-unverified', ...evidence };
  if (active.source.result !== 'source-inspected') return { result: 'active-source-unverified', ...evidence };
  if (schemaFloor !== null && active.source.migrationCeiling < schemaFloor) return { result: 'active-schema-too-old', ...evidence };
  if (active.source.backend !== expected.backend || active.cwd !== expected.backend) return { result: 'checkout-mismatch', ...evidence };
  if (active.source.migrationSourceSha256 !== expected.migrationSourceSha256 || active.source.commit !== expected.commit) return { result: 'checkout-changed-during-inspection', ...evidence };
  if (active.sourceChangedAfterStart === true) return { result: 'source-newer-than-process', ...evidence };
  if (active.sourceChangedAfterStart === null) return { result: 'process-start-unverified', ...evidence };
  return { result: 'pass', ...evidence };
}

function parseRuntimeArgs(values, expectedBackend = BACKEND) {
  const schemaFloor = values['schema-floor'] === undefined ? null : Number(values['schema-floor']);
  const pid = values['runtime-pid'] === undefined ? null : pidNumber(values['runtime-pid']);
  if ((schemaFloor !== null && (!/^\d{1,5}$/.test(values['schema-floor']) || schemaFloor < 1 || schemaFloor > 10000)) || (values['runtime-pid'] !== undefined && !pid)) throw new Error('invalid runtime target');
  return { expectedBackend: values['expected-backend'] || expectedBackend, candidates: values['candidate-backend'] || [], pm2Home: values['pm2-home'], pid, schemaFloor };
}
const runtimeOptions = { 'expected-backend': {type:'string'}, 'candidate-backend':{type:'string',multiple:true}, 'pm2-home':{type:'string'}, 'runtime-pid':{type:'string'}, 'schema-floor':{type:'string'} };
module.exports = { runtimeCheck, runtimeOptions, parseRuntimeArgs, migrationSource };

if (require.main === module) {
  try {
    const { values } = parseArgs({options: {...runtimeOptions,help:{type:'boolean'}}});
    if (values.help) console.log('node doctor-runtime.js --expected-backend PATH [--candidate-backend PATH] [--pm2-home PATH] [--runtime-pid PID] [--schema-floor N]');
    else {
      const result = runtimeCheck(parseRuntimeArgs(values));
      console.log(JSON.stringify(result));
      if (result.result !== 'pass') process.exitCode = 2;
    }
  } catch { console.error('Invalid runtime target. Use --help.'); process.exitCode = 2; }
}
