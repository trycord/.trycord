const assert = require('node:assert/strict');
const { chromium, devices } = require('playwright-core');
const root = 'http://127.0.0.1:' + (process.env.QA_PORT || '10021');
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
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
          let scenario = 'reject', posted = 0;
          await ctx.route(u => u.origin === root && u.pathname === fixture.endpoint, async route => {
            if (route.request().method() !== 'POST') return route.continue();
            posted++;
            if (scenario === 'reject') {
              scenario = 'normal';
              return route.fulfill({ status: 429, json: { error: { code: 'RATE_LIMITED' } }, headers: { 'Retry-After': '1' } });
            }
            if (scenario === 'lost') {
              scenario = 'normal';
              const accepted = await route.fetch({maxRedirects:0});
              assert.ok(accepted.ok(), 'must really reach the database before discarding the reply');
              return route.abort('failed');
            }
            return route.continue();
          });
          await ctx.addInitScript(({ root, token }) => {
            localStorage.setItem('trycord.backendUrl', root);
            localStorage.setItem('trycord.token.' + root, token);
          }, { root, token: reader.token });
          const page = await ctx.newPage();
          page.setDefaultTimeout(7500);
          page.on('pageerror', e => errors.push(e.message));
          await page.goto(root + fixture.view);
          await page.locator('.tb-convo-history').waitFor();
          const input = page.locator('.tb-composer-input');
          const submit = page.locator('.tb-composer-submit');
          const count = async body => (await req('GET', fixture.endpoint, undefined, reader.token))
            .filter(row => row.content === body).length;
          const fill = async body => { await input.fill(body); };
          const press = async () => { await submit.click(); };
          const definite = 'Rejected draft ' + label;
          await fill(definite);
          await page.locator('.tb-message-composer').evaluate(form => {
            form.requestSubmit();
            form.requestSubmit();
          });
          await page.getByText('Message not sent', { exact: true }).waitFor();
          assert.equal(posted, 1, 'a synchronous duplicate submit must not create another request');
          assert.equal(await input.inputValue(), definite);
          assert.equal(await count(definite), 0);
          await press();
          await page.waitForFunction(() => document.querySelector('.tb-composer-input').value === '');
          assert.equal(await count(definite), 1);

          const uncertain = 'Lost acknowledgement ' + label;
          scenario = 'lost';
          await fill(uncertain);
          await press();
          await page.getByText('Delivery not confirmed', { exact: true }).waitFor();
          await page.locator('[data-chat-message]').getByText(uncertain, { exact: true }).waitFor();
          assert.equal(await input.inputValue(), uncertain);
          assert.equal(await count(uncertain), 1);
          await sleep(250);
          assert.equal(posted, 3, 'must never auto-retry a missed acknowledgement');

          if (fixture.name === 'DM' && viewport.width < 500) await page.getByRole('button', { name: 'Back to messages' }).click();
          else if (viewport.width < 500) await page.getByRole('navigation', { name: 'Mobile shortcuts' })
            .getByRole('link', { name: 'Messages' }).click();
          else await page.locator('a[href="/app/dms"],a[href="/app/dms/"]').filter({ visible:true }).first().click();
          await page.waitForURL(u => !u.pathname.endsWith(fixture.view.replace('/app','')));
          // Go back with browser history, not a document reload: drafts are intentionally memory-only.
          if (fixture.name === 'DM' && viewport.width < 500) {
            await page.locator('a[href="' + fixture.view + '"]').filter({ visible: true }).first().click();
          } else await page.goBack();
          await input.waitFor();
          assert.equal(await input.inputValue(), uncertain);
          await press();
          await page.waitForFunction(() => document.querySelector('.tb-composer-input').value === '');
          assert.equal(await count(uncertain), 1, label + ': retry must not persist a duplicate');
          await fill(uncertain);
          await press();
          await page.waitForFunction(() => document.querySelector('.tb-composer-input').value === '');
          assert.equal(await count(uncertain), 2, label + ': deliberately sending the same text anew must still work');
          assert.equal(posted, 5);
          console.log('PASS ' + label + ': rejected draft survives; retry after committed-but-lost response does not duplicate; intentional repeat still works');
        } finally { await ctx.close(); }
      }
    }
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
