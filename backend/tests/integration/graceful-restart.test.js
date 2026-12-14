'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const http = require('node:http');
const { once } = require('node:events');
const WebSocket = require('ws');
const Sqlite = require('better-sqlite3');
const path = require('node:path');
const { mkdtempSync, rmSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { spawn } = require('node:child_process');
const { randomBytes } = require('node:crypto');
const { startInstance, registerUser, freePort } = require('../helpers/instance');

function partialRequest(instance, options, text) {
  let request;
  const accepted = new Promise(resolve => {
    instance.server.prependOnceListener('request', req => {
      req.once('data', () => setImmediate(resolve));
    });
  });
  const result = new Promise((resolve, reject) => {
    request = http.request(instance.baseUrl + options.path, {
      method: 'PATCH',
      headers: {
        ...options.headers,
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(text),
      },
    }, res => { res.resume(); res.once('end', () => resolve(res.statusCode)); });
    request.once('error', reject);
  });
  request.write(text.slice(0, 7));
  return { accepted, result, complete: () => request.end(text.slice(7)), destroy: () => request.destroy() };
}

test('drain announces maintenance, closes the gateway, and persists accepted writes and active jobs', { timeout: 10000 }, async t => {
  const instance = await startInstance({ jobs: true, client: false, publicSite: false });
  t.after(() => instance.stop());
  const person = await registerUser(instance, 'restart_fixture');
  const ticket = await person.post('/api/auth/ws/ticket', {});
  assert.equal(ticket.status, 200);
  const ws = new WebSocket('ws://127.0.0.1:' + instance.port + '/?ticket=' + ticket.data.ticket);
  t.after(() => ws.terminate());
  await once(ws, 'open');
  const closed = once(ws, 'close');
  assert.equal((await fetch(instance.baseUrl + '/ready')).status, 200);

  const jobs = require('../../src/services/jobs');
  let done;
  let entered;
  const finishing = new Promise(resolve => { done = resolve; });
  const started = new Promise(resolve => { entered = resolve; });
  jobs.register('test.restart', () => { entered(); return finishing; });
  const activeJob = await jobs.enqueue('test.restart', {});
  await started;
  t.after(done);
  const waitingJob = await jobs.enqueue('test.restart', { second: true });
  const request = partialRequest(instance, { path: '/api/users/me', headers: { Authorization: 'Bearer ' + person.token } },
    JSON.stringify({ displayName: 'Saved before restart' }));
  t.after(request.destroy);
  await request.accepted;

  const drain = instance.close();
  assert.equal(instance.close(), drain, 'every caller must await the same work');
  for (const route of ['/ready', '/api/health']) {
    const response = await fetch(instance.baseUrl + route);
    assert.equal(response.status, 503);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.equal(response.headers.get('retry-after'), '3');
    assert.equal((await response.json()).status, 'draining');
  }
  assert.equal((await fetch(instance.baseUrl + '/health')).status, 200);
  const rejected = await fetch(instance.baseUrl + '/api/users/me', {
    method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: '{',
  });
  assert.equal(rejected.status, 503, 'new work should be gated before even parsing a request');
  assert.equal((await rejected.json()).error.code, 'MAINTENANCE');
  assert.equal((await closed)[0], 1012);
  const joining = new WebSocket('ws://127.0.0.1:' + instance.port + '/');
  const retry = await new Promise((resolve, reject) => {
    joining.once('unexpected-response', (req, res) => {
      res.resume();
      req.destroy();
      resolve(res.statusCode);
    });
    joining.on('error', reject);
  });
  assert.equal(retry, 503);
  request.complete();
  assert.equal(await request.result, 200);
  done();
  assert.equal(await drain, true);

  const stored = new Sqlite(path.join(instance.dir, 'instance.db'), { readonly: true });
  try {
    assert.equal(stored.prepare('SELECT display_name FROM users WHERE id = ?').get(person.user.id).display_name, 'Saved before restart');
    assert.equal(stored.prepare('SELECT status FROM jobs WHERE id = ?').get(activeJob).status, 'done');
    assert.equal(stored.prepare('SELECT status FROM jobs WHERE id = ?').get(waitingJob).status, 'pending');
  } finally { stored.close(); }
});

test('the deadline interrupts a stalled upload rather than leaving the listener up forever', { timeout: 6500 }, async t => {
  const instance = await startInstance({
    client: false, publicSite: false, env: { TRYCORD_SHUTDOWN_TIMEOUT_MS: '1500' },
  });
  t.after(() => instance.stop());
  const request = partialRequest(instance, { path:'/api/users/me' }, '{"displayName":"uncertain"}');
  const interrupted = assert.rejects(request.result);
  t.after(request.destroy);
  await request.accepted;
  const start = Date.now();
  assert.equal(await instance.close(), false);
  assert.ok(Date.now() - start < 3500);
  await interrupted;
  await assert.rejects(fetch(instance.baseUrl + '/health'));
});

test('the CLI actually restarts after signals, with database and sessions intact', { timeout: 10000 }, async t => {
  const dir = mkdtempSync(path.join(tmpdir(), 'trycord-graceful-cli-'));
  const envFile = path.join(dir, 'fixture.env');
  const port = await freePort();
  const baseUrl = 'http://127.0.0.1:' + port;
  writeFileSync(envFile, Object.entries({
    HOST: '127.0.0.1', PORT: port, JWT_SECRET: randomBytes(32).toString('hex'),
    NODE_ENV: 'test', DB_CLIENT: 'sqlite', DB_FILE: path.join(dir, 'instance.db'),
    TRYCORD_DB_ENV_ONLY: '1', TRYCORD_DB_CONFIG_FILE: path.join(dir, 'db.json'),
    STORAGE_DRIVER: 'local', UPLOAD_DIR: path.join(dir, 'uploads'),
    MAIL_MODE: 'disabled', REGISTRATION_ENABLED: 'on', EMAIL_VERIFICATION_REQUIRED: 'off',
    TRYCORD_DEPLOYMENT_ROLE: 'backend', JOBS_WORKERS: '1', PUSH_NOTIFICATIONS_ENABLED: 'off',
  }).map(([key, value]) => key + '=' + value).join('\n'));
  const children = new Set();
  t.after(() => {
    for (const child of children) child.kill('SIGKILL');
    rmSync(dir, { recursive: true, force: true });
  });
  async function boot() {
    const child = spawn(process.execPath, [path.join(__dirname, '../../src/server.js')], {
      env: { PATH: process.env.PATH, DOTENV_CONFIG_PATH: envFile },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    children.add(child);
    let output = '';
    const exited = once(child, 'exit').then(exit => { children.delete(child); return exit; });
    child.stderr.on('data', data => { output += data.toString(); });
    const ready = new Promise(resolve => {
      child.stdout.on('data', data => {
        output += data.toString();
        if (output.includes('Web client available at')) resolve();
      });
    });
    await Promise.race([ready, exited.then(() => { throw Error(output); })]);
    return { child, exited };
  }
  const first = await boot();
  const reader = await registerUser({ baseUrl }, 'cli_restart_fixture');
  first.child.kill('SIGTERM');
  let observed = false;
  for (let n = 0; n < 20 && !observed; n++) {
    const response = await fetch(baseUrl + '/api/health');
    observed = (await response.json()).status === 'draining';
    if (!observed) await new Promise(resolve => setTimeout(resolve, 20));
  }
  assert.equal(observed, true);
  assert.deepEqual(await first.exited, [0, null]);

  const replacement = await boot();
  assert.equal((await fetch(baseUrl + '/ready')).status, 200);
  const accepted = await reader.get('/api/users/me');
  assert.equal(accepted.status, 200);
  assert.equal(accepted.data.id, reader.user.id);
  replacement.child.kill('SIGINT');
  assert.deepEqual(await replacement.exited, [0, null]);
});
