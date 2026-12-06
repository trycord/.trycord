// The community report queue is a page of the product, not a decoration.
//
// The backend has a complete moderation family for a community; this test
// keeps the desktop surface honest: it may only call methods the API has,
// only send statuses the server accepts, and it must draw the reports it was
// given rather than an empty panel.

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { installDomStub, installFetchStub } from './helpers/dom-stub.js';

installDomStub();

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const { reportQueue } = await import('../js/features/communitySettings/reportQueue.js');
const { default: Api } = await import('../packages/api.js');

const source = fs.readFileSync(path.join(ROOT, 'frontend', 'js', 'features',
  'communitySettings', 'reportQueue.js'), 'utf8');
const backend = fs.readFileSync(path.join(ROOT, 'backend', 'src', 'services',
  'trustsafety.js'), 'utf8');

function context(failures) {
  return {
    serverId: 's1',
    report: { answered() {}, fail(e) { failures.push(e); } },
  };
}

test('the community report queue', async (t) => {
  await t.test('calls only methods the client actually has', () => {
    const names = [...new Set([...source.matchAll(/\bApi\.([A-Za-z][A-Za-z0-9]*)\s*\(/g)]
      .map((m) => m[1]))];
    assert.ok(names.length >= 5, 'the queue is not wired to the moderation API');
    for (const name of names) {
      assert.equal(typeof Api[name], 'function', name + ' is not an API method');
    }
  });

  await t.test('uses only statuses the server accepts', () => {
    const declared = /REPORT_STATUSES\s*=\s*\[([^\]]+)\]/.exec(backend);
    assert.ok(declared, 'the backend status list was not found');
    const accepted = declared[1];
    for (const status of ['OPEN', 'UNDER_REVIEW', 'RESOLVED', 'DISMISSED']) {
      assert.ok(accepted.includes("'" + status + "'"), status + ' is not a server status');
    }
  });

  await t.test('draws the reports the server answered', async () => {
    const failures = [];
    const calls = installFetchStub({
      'http://localhost/api/servers/s1/moderation/reports?limit=100': {
        json: [{ id: 'r1', reason: 'Spam in a channel', status: 'OPEN',
          targetType: 'message', reporterName: 'ada', createdAt: '2026-01-01T00:00:00.000Z' }],
      },
      'http://localhost/api/servers/s1/moderation/overview': {
        json: { openReports: 1, openCases: 1, openAppeals: 0, activeWarnings: 0 },
      },
    });
    const queue = reportQueue(Object.assign({ canWork: () => true }, context(failures)));
    await queue.load();
    assert.deepEqual(failures, []);
    assert.match(queue.node.textContent, /Report queue/);
    assert.match(queue.node.textContent, /Spam in a channel/);
    assert.match(queue.node.textContent, /Open reports/);
    assert.ok(calls.some((c) => c.url.includes('/moderation/reports')),
      'the queue never asked the server for reports');
    assert.ok(calls.some((c) => c.url.includes('/moderation/overview')),
      'the queue never asked the server for the counts');
  });

  await t.test('a reader who may not work reports is not offered the queue', async () => {
    const failures = [];
    const calls = installFetchStub({});
    const queue = reportQueue(Object.assign({ canWork: () => false }, context(failures)));
    await queue.load();
    assert.deepEqual(failures, []);
    assert.match(queue.node.textContent, /No report queue here/);
    assert.equal(calls.length, 0, 'the queue fetched with no moderation grant');
  });
});
