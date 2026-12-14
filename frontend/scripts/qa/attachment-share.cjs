const assert = require('node:assert/strict');
const { chromium, devices } = require('playwright-core');
const root = 'http://127.0.0.1:' + (process.env.QA_PORT || '10021');
async function req(method, route, body, token) {
  const res = await fetch(root + route, {
    redirect: 'error', method, headers: { 'Content-Type': 'application/json', ...(token && { Authorization: 'Bearer ' + token }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  assert.ok(res.ok, method + ' ' + route + ': ' + res.status);
  return res.json();
}
async function register(username) {
  return req('POST', '/api/auth/register', {
    username, displayName: username, password: 'LocalTimeline-Only-27', termsVersion: '1.0', privacyVersion: '1.0',
  });
}
(async () => {
  const reader = await register('timeline_reader');
  const writer = await register('timeline_writer');
  const dm = await req('POST', '/api/dms', { userId: writer.user.id }, reader.token);
  const community = await req('POST', '/api/servers', { name: 'Timeline QA' }, writer.token);
  const invite = await req('POST', '/api/servers/' + community.serverId + '/invites', { maxUses: 5 }, writer.token);
  await req('POST', '/api/invites/' + invite.code + '/join', {}, reader.token);
  const tree = await req('GET', '/api/servers/' + community.serverId + '/channels', undefined, reader.token);
  const channel = tree.channels.find(row => row.type === 'text');
  assert.ok(channel, 'expected a seeded text channel');
  const fixtures = [
    { name: 'DM', view: '/app/dms/' + dm.id, endpoint: '/api/dms/' + dm.id + '/messages' },
    { name: 'Channel', view: '/app/server/' + community.serverId + '/channel/' + channel.id, endpoint: '/api/channels/' + channel.id + '/messages' },
  ];
  const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN, args: ['--no-sandbox', '--disable-background-networking', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'] });
  const errors = [];
  try {
    for (const fixture of fixtures) {
      for (const viewport of [devices['iPhone 13'].viewport, { width: 1440, height: 900 }]) {
        const ctx = await browser.newContext({ serviceWorkers: 'block', ...(viewport.width < 500 ? devices['iPhone 13'] : {}), viewport });
        try {
          await ctx.route(url => url.origin !== root, route => route.abort('blockedbyclient'));
          await ctx.routeWebSocket(url => url.origin !== root.replace('http:', 'ws:'), socket => socket.close());
          const label = fixture.name + ' ' + viewport.width;
          await ctx.addInitScript(({ root, token }) => {
            localStorage.setItem('trycord.backendUrl', root);
            localStorage.setItem('trycord.token.' + root, token);
          }, { root, token: reader.token });
          const page = await ctx.newPage();
          page.setDefaultTimeout(7500);
          page.on('pageerror', e => errors.push(e.message));
          await page.goto(root + fixture.view);
          const input = page.locator('.tb-message-composer input[type=file]');
          await page.getByRole('button', {name:'Attach a file'}).waitFor();
          let release, reached, posts = 0;
          const hold = new Promise(resolve => { release = resolve; });
          const begun = new Promise(resolve => { reached = resolve; });
          const upload = url => url.origin === root && url.pathname === fixture.endpoint.replace(/\/messages$/, '/attachments');
          const file = name => ({ name, mimeType:'text/plain', buffer:Buffer.from('local fixture') });
          const delayed = async route => { reached(); await hold; await route.continue(); };
          await page.route(upload, delayed);
          await page.route(url => url.origin === root && url.pathname === fixture.endpoint, async route => {
            if (route.request().method() === 'POST') posts++;
            await route.continue();
          });
          await input.setInputFiles(file('cancel.txt'));
          await Promise.race([begun, page.waitForTimeout(5000).then(() => { throw Error('Upload did not start'); })]);
          await page.getByRole('button', {name:'Cancel sharing'}).click();
          await page.getByText('Sharing cancelled. Waiting for the upload to finish…').waitFor();
          release();
          await page.getByText(/No attachment message was sent/).waitFor();
          assert.equal(posts, 0);
          await page.unroute(upload, delayed);
          const failed = route => route.fulfill({status:413, json:{code:'VALIDATION_ERROR'}});
          await page.route(upload, failed);
          await input.setInputFiles(file('too-big.txt'));
          await page.getByText('The file exceeds this instance’s upload limit.').waitFor();
          assert.equal(posts, 0);
          await page.unroute(upload, failed);
          const name = 'works-' + viewport.width + '.txt';
          await input.setInputFiles(file(name));
          await page.getByRole('button', {name:'Download ' + name}).waitFor();
          assert.equal(posts, 1);
          console.log('PASS ' + label + ': cancelled sharing made no message POST; upload rejection recoverable; next file shared once');
        } finally { await ctx.close(); }
      }
    }
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
