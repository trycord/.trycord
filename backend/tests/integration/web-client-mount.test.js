'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { once } = require('node:events');
const test = require('node:test');
const express = require('express');
const serve = require('../../src/serve-client');

async function fixture(t, built) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'trycord-canonical-app-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const write = async (name, html) => {
    const file = path.join(dir, name);
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, html);
  };
  await write('frontend/index.html', '<html>old source client</html>');
  await write('public/home.html', '<html>public site</html>');
  await write('public/communities.html', '<html>public communities</html>');
  await write('public/status.html', '<html>public status</html>');
  await write('public/404.html', '<html>not found</html>');
  await write('public/app/index.html', '<html>old public client</html>');
  await write('public/app/old.js', 'old public bundle');
  if (built) {
    await write('frontend/dist/index.html', '<base href="/"><meta name="trycord-auth" content="app"><div id="root"></div>');
    await write('frontend/dist/assets/client.js', 'rebuilt app bundle');
  }
  const saved = process.env.TRYCORD_CLIENT_DIR;
  process.env.TRYCORD_CLIENT_DIR = path.join(dir, 'frontend');
  const app = express();
  const appMount = '/app';
  const opts = { serverDir: path.join(dir, 'backend', 'src'), appMount, originOf: serve.originOf };
  const publicDir = serve.mountPublicSite(app, opts);
  let clientDir;
  try { clientDir = serve.mountClient(app, opts); }
  finally {
    if (saved === undefined) delete process.env.TRYCORD_CLIENT_DIR;
    else process.env.TRYCORD_CLIENT_DIR = saved;
  }
  serve.mountSpaFallback(app, {
    clientDir, publicDir, appMount,
    mountOf: (url) => url === '/app' || url.startsWith('/app/') ? appMount : '',
  });
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve) => server.close(resolve)));
  return (route) => fetch('http://127.0.0.1:' + server.address().port + route, { redirect: 'manual' });
}

test('one reworked app shell owns the mount, assets and reloaded deep links', async (t) => {
  const get = await fixture(t, true);
  for (const route of ['/app?from=bookmark', '/app/index.html?from=bookmark']) {
    const alias = await get(route);
    assert.equal(alias.status, 302);
    assert.equal(alias.headers.get('location'), '/app/?from=bookmark');
  }
  const app = await get('/app/');
  assert.equal(app.status, 200);
  assert.equal(app.headers.get('cache-control'), 'no-store');
  const shell = await app.text();
  assert.match(shell, /<base href="\/app\/"/);
  assert.match(shell, /<div id="root"/);
  for (const route of ['/app/settings/privacy', '/app/search', '/app/you', '/app/collections/collection-id',
    '/app/developer/applications', '/app/federation/community/remote-id/server-id', '/app/communities', '/app/status']) {
    const response = await get(route);
    assert.equal(response.status, 200, route);
    assert.equal(await response.text(), shell, route);
  }
  assert.equal(await (await get('/app/assets/client.js')).text(), 'rebuilt app bundle');
  assert.equal((await get('/app/old.js')).status, 404);
  assert.equal((await get('/app/api/missing')).status, 404);
  assert.match(await (await get('/')).text(), /public site/);
  assert.match(await (await get('/communities')).text(), /public communities/);
  assert.match(await (await get('/status')).text(), /public status/);
});

test('without the rework build, the mount never serves old source or public HTML', async (t) => {
  const get = await fixture(t, false);
  for (const route of ['/app', '/app/', '/app/index.html', '/app/old.js']) {
    const response = await get(route);
    assert.equal(response.status, 404, route);
    assert.match(await response.text(), /not found/, route);
  }
});
