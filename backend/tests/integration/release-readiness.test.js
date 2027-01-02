'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { execFile } = require('node:child_process');
const { createServer } = require('node:http');
const { once } = require('node:events');
const { join } = require('node:path');
const { promisify } = require('node:util');
const { startInstance } = require('../helpers/instance');
const { VERSION } = require('../../src/version');

const exec = promisify(execFile);
const CLI = join(__dirname, '../../scripts/release-readiness.js');

async function run(port, values = {}, extra = []) {
  try {
    const response = await exec(process.execPath, [
      CLI, '--port', String(port), '--instance-id', values.id || 'genesis-staging',
      '--version', values.version || VERSION, ...extra,
    ]);
    return { code: 0, stdout: JSON.parse(response.stdout) };
  } catch (error) {
    if (error.code !== 2) throw error;
    return { code: 2, stdout: error.stdout ? JSON.parse(error.stdout) : null };
  }
}

test('disposable Trycord passes the CLI; stale target identity, wrong version and missing client fail', async t => {
  // A deliberately API-only stage: the client, if required, must fail closed.
  const instance = await startInstance({
    jobs: false, client: false, env: { TRYCORD_INSTANCE_ID: 'genesis-staging' },
  });
  t.after(() => instance.stop());
  const ok = await run(instance.port);
  assert.deepEqual(ok, { code: 0, stdout: {
    decision: 'passed-http-smoke', readiness: { result: 'pass' }, apiHealth: { result: 'pass' },
  } });
  const wrongIdentity = await run(instance.port, { id: 'preview-previous' });
  assert.equal(wrongIdentity.code, 2);
  assert.equal(wrongIdentity.stdout.readiness.result, 'instance-mismatch');
  assert.equal(wrongIdentity.stdout.apiHealth.result, 'instance-mismatch');
  const wrongVersion = await run(instance.port, { version: '0.0.0' });
  assert.equal(wrongVersion.code, 2);
  assert.equal(wrongVersion.stdout.apiHealth.result, 'version-mismatch');
  const missingClient = await run(instance.port, {}, ['--require-client']);
  assert.equal(missingClient.code, 2);
  assert.equal(missingClient.stdout.apiHealth.result, 'client-missing');
});

test('release CLI does not follow redirects or print unexpected response data', async t => {
  const visited = [];
  const server = createServer((request, response) => {
    visited.push(request.method + ' ' + request.url);
    if (request.url === '/ready') {
      response.writeHead(302, { Location: '/private-fixture' });
      response.end();
      return;
    }
    response.writeHead(200, { 'Content-Type': 'application/json' });
    response.end(JSON.stringify({ private: 'avoid-logging-body', tooBig: 'x'.repeat(8192) }));
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const checked = await run(server.address().port);
  assert.equal(checked.code, 2);
  assert.deepEqual(visited.sort(), ['GET /api/health', 'GET /ready']);
  assert.deepEqual(checked.stdout.readiness, { result: 'unexpected-response', status: 302 });
  assert.deepEqual(checked.stdout.apiHealth, { result: 'oversized-response' });
  assert.ok(!JSON.stringify(checked.stdout).includes('avoid-logging-body'));
  assert.equal((await run(65536)).code, 2);
});
