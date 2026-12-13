'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { startInstance } = require('../helpers/instance');

test('public auth links use the bundled app gate when a modern client is mounted', async (t) => {
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'trycord-front-door-'));
  const client = path.join(temp, 'client');
  await fs.mkdir(client);
  await fs.writeFile(path.join(client, 'index.html'),
    '<html><head><base href="/"><meta name="trycord-auth" content="app" /></head><body><div id="root"></div></body></html>');
  const instance = await startInstance({
    jobs: false, env: { TRYCORD_CLIENT_DIR: client, TRYCORD_APP_MOUNT: '/app' },
  });
  t.after(async () => { await instance.stop(); await fs.rm(temp, { recursive: true, force: true }); });

  for (const route of ['/register', '/login', '/forgot', '/reset-password', '/verify-email',
    '/reset-password/test-token', '/verify-email/test-token', '/app/register']) {
    const reply = await fetch(instance.baseUrl + route, { redirect: 'manual' });
    assert.equal(reply.status, 200, route);
    assert.equal(reply.headers.get('location'), null, route);
    assert.equal(reply.headers.get('cache-control'), 'no-store', route);
    if (!route.startsWith('/app/')) assert.equal(reply.headers.get('referrer-policy'), 'no-referrer', route);
    const html = await reply.text();
    assert.match(html, /<meta name="trycord-auth" content="app"/, route);
    assert.match(html, /<base href="\/app\/"/, route);
    assert.doesNotMatch(html, /test-token/, route);
  }
  for (const [file, canonical] of [['/privacy.html', '/privacy'], ['/documentation.html', '/docs'],
    ['/home.html', '/'], ['/developers.html', '/developers'], ['/developers/index.html', '/developers/']]) {
    const actual = await fetch(instance.baseUrl + file, { redirect: 'manual' });
    assert.equal(actual.status, 302, file);
    assert.equal(actual.headers.get('location'), canonical, file);
  }
  const old = await fetch(instance.baseUrl + '/login.html?next=%2Fdeveloper', { redirect: 'manual' });
  assert.equal(old.status, 302);
  assert.equal(old.headers.get('location'), '/login?next=%2Fdeveloper');
  assert.equal(old.headers.get('cache-control'), 'no-store');
  assert.doesNotMatch(await (await fetch(instance.baseUrl + '/')).text(), /<meta name="trycord-auth"/,
    'the website still owns the public landing page');
});
