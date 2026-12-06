// Community Memory is a real section of the settings studio, not an API
// with no door. These checks keep its methods honest and make sure the
// entries the server answered actually reach the page.

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { installDomStub, installFetchStub } from './helpers/dom-stub.js';

installDomStub();

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const { memorySection } = await import('../js/features/communitySettings/memory.js');
const { default: Api } = await import('../packages/api.js');
const source = fs.readFileSync(path.join(ROOT, 'frontend', 'js', 'features',
  'communitySettings', 'memory.js'), 'utf8');

function context() {
  return {
    serverId: 's1',
    page: { id: 'community.settings.memory' },
    query: new Map(),
    params: { id: 's1' },
    user: { id: 'u1', username: 'ada' },
  };
}

test('the community memory section', async (t) => {
  await t.test('calls only methods the client actually has', () => {
    const names = [...new Set([...source.matchAll(/\bApi\.([A-Za-z][A-Za-z0-9]*)\s*\(/g)]
      .map((m) => m[1]))];
    assert.ok(names.length >= 4, 'memory is not wired to its API');
    for (const name of names) assert.equal(typeof Api[name], 'function', name + ' is not an API method');
  });

  await t.test('drawn entries contain the words the server sent', async () => {
    const calls = installFetchStub({
      'http://localhost/api/servers/s1/communityMemory': {
        json: [{ id: 'e1', title: 'Where the keys live', body: 'In the locked cabinet.',
          authorName: 'Ada', revisionCount: 2, updatedAt: '2026-01-01T00:00:00.000Z' }],
      },
    });
    const view = memorySection(context());
    assert.ok(view && view.node, 'the section drew nothing');
    assert.equal(typeof view.onMount, 'function', 'the section never loads its entries');
    await view.onMount();
    assert.match(view.node.textContent, /Where the keys live/);
    assert.ok(calls.some((c) => c.url.includes('/communityMemory')),
      'the section never asked the server for entries');
  });

  await t.test('an empty community is told rather than left blank', async () => {
    installFetchStub({ 'http://localhost/api/servers/s1/communityMemory': { json: [] } });
    const view = memorySection(context());
    await view.onMount();
    assert.match(view.node.textContent, /Nothing written down yet/);
  });
});
