'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { execFile } = require('node:child_process');
const { join } = require('node:path');
const { promisify } = require('node:util');
const { startInstance } = require('../helpers/instance');
const { VERSION } = require('../../src/version');

const exec = promisify(execFile);
const CLI = join(__dirname, '../../scripts/doctor.js');

async function run(...args) {
  try {
    const { stdout, stderr } = await exec(process.execPath, [CLI, ...args], { env: {
      ...process.env, DB_CLIENT: 'not-a-real-engine', DB_FILE: 'doctor-test-private-value',
    } });
    return { code: 0, stdout: JSON.parse(stdout), stderr };
  } catch (error) {
    if (error.code !== 2) throw error;
    return { code: 2, stdout: error.stdout ? JSON.parse(error.stdout) : null, stderr: error.stderr };
  }
}

test('installer preflight does not load database configuration; SQLite probe is in memory', async () => {
  const local = await run('--sqlite-smoke');
  assert.equal(local.code, 0);
  assert.equal(local.stdout.checks.sqlite.result, 'pass');
  assert.equal(local.stdout.checks.dependencies.result, 'pass');
  assert.equal(local.stdout.checks.readiness, undefined);
  assert.doesNotMatch(JSON.stringify(local), /doctor-test-private-value|not-a-real-engine/);
});

test('doctor verifies a real disposable backend and rejects the wrong instance/version', async t => {
  const instance = await startInstance({ jobs: false, client: false, env: {
    TRYCORD_INSTANCE_ID: 'doctor-stage',
  } });
  t.after(() => instance.stop());
  const target = ['--port', String(instance.port)];
  const ready = await run(...target, '--instance-id', 'doctor-stage', '--version', VERSION);
  assert.equal(ready.code, 0);
  assert.equal(ready.stdout.checks.readiness.result, 'pass');
  assert.equal(ready.stdout.checks.apiHealth.result, 'pass');
  const wrong = await run(...target, '--instance-id', 'other-host', '--version', VERSION);
  assert.equal(wrong.code, 2);
  assert.equal(wrong.stdout.checks.apiHealth.result, 'instance-mismatch');
  const stale = await run(...target, '--instance-id', 'doctor-stage', '--version', '0.0.0');
  assert.equal(stale.code, 2);
  assert.equal(stale.stdout.checks.apiHealth.result, 'version-mismatch');
});

test('doctor rejects partial targets before probing and never echoes supplied values', async () => {
  for (const args of [['--port', '1'], ['--require-client'], ['--database-url', 'doctor-test-private-value']]) {
    const result = await run(...args);
    assert.equal(result.code, 2);
    assert.equal(result.stdout, null);
    assert.doesNotMatch(result.stderr, /doctor-test-private-value/);
  }
});
