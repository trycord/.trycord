#!/usr/bin/env node
'use strict';

// This command never loads .env, opens a configured database, or changes state.
const { spawnSync } = require('node:child_process');
const { statfsSync } = require('node:fs');
const { resolve } = require('node:path');
const { parseArgs } = require('node:util');
const { dependencies } = require('../package.json');
const { probe } = require('./release-readiness');

const BACKEND = resolve(__dirname, '..');
const USAGE = 'npm --prefix backend run doctor -- [--sqlite-smoke] [--port PORT --instance-id ID --version VERSION [--require-client]]';

function parse(args) {
  const { values } = parseArgs({ args, options: {
    help: { type: 'boolean' }, 'sqlite-smoke': { type: 'boolean' },
    port: { type: 'string' }, 'instance-id': { type: 'string' }, version: { type: 'string' },
    'require-client': { type: 'boolean' },
  } });
  if (values.port !== undefined || values['instance-id'] !== undefined ||
      values.version !== undefined || values['require-client']) {
    if (!/^\d{1,5}$/.test(values.port || '') || Number(values.port) < 1 ||
        Number(values.port) > 65535 || !/^[\w.:-]{1,128}$/.test(values['instance-id'] || '') ||
        !/^[0-9A-Za-z.+-]{1,64}$/.test(values.version || '')) throw new Error('incomplete target');
  }
  return values;
}

function dependencyCheck() {
  const missing = Object.keys(dependencies).filter(name => {
    try { require.resolve(name); return false; } catch { return true; }
  });
  return { result: missing.length === 0 ? 'pass' : 'missing-dependencies', missing };
}

function sqliteCheck() {
  // Isolate a failing native module or ABI from the doctor itself. No inherited
  // NODE_OPTIONS, NODE_PATH, shell config, credentials, or database settings.
  const child = spawnSync(process.execPath, ['-e',
    "const DB = require('better-sqlite3'); const db = new DB(':memory:'); " +
    "try { if (db.prepare('SELECT 1 AS verified').get().verified !== 1) process.exitCode = 1; } finally { db.close(); }",
  ], { cwd: BACKEND, env: {}, stdio: 'ignore', timeout: 5000 });
  if (child.error?.code === 'ETIMEDOUT') return { result: 'timeout' };
  if (child.signal) return { result: 'native-process-terminated', signal: child.signal };
  return { result: child.status === 0 ? 'pass' : 'native-smoke-failed' };
}

async function main(args) {
  const values = parse(args);
  if (values.help) { console.log(USAGE); return; }
  const node = { result: Number(process.versions.node.split('.')[0]) >= 22 ? 'pass' : 'unsupported-node',
    version: process.versions.node };
  const host = { platform: process.platform, architecture: process.arch };
  try {
    const fs = statfsSync(BACKEND, { bigint: true });
    host.checkoutFreeMiB = Number((fs.bsize * fs.bavail) / 1048576n);
  } catch { host.checkoutFreeMiB = null; }
  const checks = { node, dependencies: dependencyCheck() };
  if (values['sqlite-smoke']) checks.sqlite = sqliteCheck();
  if (values.port) {
    const expected = { instanceId: values['instance-id'], version: values.version,
      requireClient: values['require-client'] };
    [checks.readiness, checks.apiHealth] = await Promise.all([
      probe(Number(values.port), '/ready', expected), probe(Number(values.port), '/api/health', expected),
    ]);
  }
  const passed = Object.values(checks).every(check => check.result === 'pass');
  console.log(JSON.stringify({ decision: passed ? 'passed-requested-checks' : 'failed-checks', host, checks }));
  if (!passed) process.exitCode = 2;
}

main(process.argv.slice(2)).catch(() => { console.error(USAGE); process.exitCode = 2; });
