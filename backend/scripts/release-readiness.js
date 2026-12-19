#!/usr/bin/env node
'use strict';

// Read a separately started release fixture through its real HTTP entry points.
// This never starts, stops, updates, or authenticates to an instance.
const { parseArgs } = require('node:util');

const BODY_LIMIT = 8192;
const TIMEOUT_MS = 3000;

async function readHealth(port, endpoint) {
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  try {
    const response = await fetch('http://127.0.0.1:' + port + endpoint, {
      method: 'GET', redirect: 'manual', signal,
      headers: { Accept: 'application/json', 'Cache-Control': 'no-cache' },
    });
    if (response.status !== 200 || !/^application\/json(?:\s*;|\s*$)/i.test(response.headers.get('content-type') || '')) {
      await response.body?.cancel();
      return { result: 'unexpected-response', status: response.status };
    }
    const reader = response.body?.getReader();
    if (!reader) return { result: 'invalid-json' };
    const decoder = new TextDecoder();
    let bytes = 0;
    let input = '';
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > BODY_LIMIT) {
        await reader.cancel();
        return { result: 'oversized-response' };
      }
      input += decoder.decode(value, { stream: true });
    }
    try { return { result: 'read', data: JSON.parse(input + decoder.decode()) }; }
    catch { return { result: 'invalid-json' }; }
  } catch {
    return { result: signal.aborted ? 'timeout' : 'unreachable' };
  }
}

async function probe(port, endpoint, expected) {
  const response = await readHealth(port, endpoint);
  if (response.result !== 'read') return response;
  const { data } = response;
  if (data?.ok !== true) return { result: 'not-ready' };
  if (data.instanceId !== expected.instanceId) return { result: 'instance-mismatch' };
  if (endpoint === '/api/health') {
    if (data.version !== expected.version) return { result: 'version-mismatch' };
    if (data.db !== 'ok') return { result: 'database-not-ready' };
    if (expected.requireClient && data.client !== true) return { result: 'client-missing' };
  }
  return { result: 'pass' };
}

async function main(args) {
  const { values } = parseArgs({
    args,
    options: {
      port: { type: 'string' },
      'instance-id': { type: 'string' },
      version: { type: 'string' },
      'require-client': { type: 'boolean', default: false },
    },
  });
  const expected = {
    instanceId: values['instance-id'], version: values.version,
    requireClient: values['require-client'],
  };
  if (!/^\d{1,5}$/.test(values.port || '') || Number(values.port) < 1 ||
      Number(values.port) > 65535 || !/^[\w.:-]{1,128}$/.test(expected.instanceId || '') ||
      !/^[0-9A-Za-z.+-]{1,64}$/.test(expected.version || '')) {
    throw new Error('Provide --port PORT --instance-id STAGING_ID --version RELEASE_VERSION [--require-client].');
  }
  const port = Number(values.port);
  const [readiness, apiHealth] = await Promise.all([
    probe(port, '/ready', expected), probe(port, '/api/health', expected),
  ]);
  const passed = [readiness, apiHealth].every(check => check.result === 'pass');
  console.log(JSON.stringify({ decision: passed ? 'passed-http-smoke' : 'failed-http-smoke', readiness, apiHealth }));
  if (!passed) process.exitCode = 2;
}

module.exports = { probe };

if (require.main === module) main(process.argv.slice(2)).catch(() => {
  console.error('Use: node backend/scripts/release-readiness.js --port PORT --instance-id STAGING_ID --version RELEASE_VERSION [--require-client].');
  process.exitCode = 2;
});
