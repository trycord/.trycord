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
      await req('POST', fixture.endpoint, {content: 'Reply root'}, writer.token);
      await req('POST', fixture.endpoint, {content: 'Other root'}, writer.token);
      for (const viewport of [devices['iPhone 13'].viewport, { width: 1440, height: 900 }]) {
        const ctx = await browser.newContext({ serviceWorkers: 'block', ...(viewport.width < 500 ? devices['iPhone 13'] : {}), viewport });
        try {
          await ctx.route(url => url.origin !== root, route => route.abort('blockedbyclient'));
          await ctx.routeWebSocket(url => url.origin !== root.replace('http:', 'ws:'), socket => socket.close());
          const label = fixture.name + ' ' + viewport.width;
          let scenario = 'reject', posted = 0, releaseConfirm, acceptedConfirm;
          const delayedConfirmation = new Promise(resolve => { acceptedConfirm = resolve; });
          const release = new Promise(resolve => { releaseConfirm = resolve; });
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
            if (scenario === 'delay') {
              scenario = 'normal';
              const accepted = await route.fetch({maxRedirects:0});
              assert.ok(accepted.ok());
              acceptedConfirm();
              await release;
              return route.fulfill({response:accepted});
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
          const input = page.getByRole('textbox', {name:'Reply in thread'});
          const submit = page.getByRole('button', {name:'Reply',exact:true});
          const open = async (target = 'Reply root', blocked = false) => {
            const row = page.locator('[data-chat-message]').filter({hasText:target}).first();
            await row.click({button:'right'});
            await page.getByRole('menuitem', {name:'Reply in thread'}).click();
            if (!blocked) await input.waitFor();
          };
          const close = async () => {
            const closeButton = page.getByRole('button', {name: /Close thread|Back to conversation/}).filter({visible:true}).first();
            await closeButton.click();
            await input.waitFor({state:'hidden'});
          };
          let failRead = true;
          await page.route(url => url.origin === root && url.pathname.startsWith(fixture.endpoint + '/') && url.pathname.endsWith('/thread'), route => {
            if (!failRead) return route.continue();
            failRead = false;
            return route.abort('failed');
          });
          await open('Reply root', true);
          await page.getByRole('button', {name:'Retry thread'}).click();
          await input.fill('Keep this reply');
          await close();
          await open('Other root');
          assert.equal(await input.inputValue(), '', label + ': drafts must not leak into another thread');
          await close();
          await open();
          assert.equal(await input.inputValue(), 'Keep this reply', label + ': reopening the thread must preserve the reply');
          assert.equal(await page.evaluate(() => [localStorage, sessionStorage].some(storage =>
            Object.values(storage).some(value => value.includes('Keep this reply')))), false, 'reply drafts are memory-only');
          const rootId = await page.getByRole('region', {name:'Original message'}).locator('[data-chat-message]').getAttribute('data-chat-message');
          const threadApi = fixture.endpoint + '/' + rootId + '/thread';
          const count = async body => (await req('GET', threadApi, undefined, reader.token)).replies
            .filter(row => row.content === body).length;
          const fill = async body => { await input.fill(body); };
          const press = async () => { await submit.click(); };
          const definite = 'Rejected draft ' + label;
          await fill(definite);
          await page.locator('form').filter({ has: input }).evaluate(form => {
            form.requestSubmit();
            form.requestSubmit();
          });
          await page.getByText('Reply not sent', { exact: true }).waitFor();
          assert.equal(posted, 1, 'a synchronous duplicate submit must not create another request');
          assert.equal(await input.inputValue(), definite);
          assert.equal(await count(definite), 0);
          await press();
          await page.waitForFunction(() => [...document.querySelectorAll('textarea')].some(el => el.getAttribute('aria-label') === 'Reply in thread' && el.value === ''));
          assert.equal(await count(definite), 1);

          const uncertain = 'Lost acknowledgement ' + label;
          scenario = 'lost';
          await fill(uncertain);
          await press();
          await page.getByText('Delivery not confirmed', { exact: true }).waitFor();

          assert.equal(await input.inputValue(), uncertain);
          assert.equal(await count(uncertain), 1);
          await sleep(250);
          assert.equal(posted, 3, 'must never auto-retry a missed acknowledgement');

          await close();
          if (fixture.name === 'DM' && viewport.width < 500) await page.getByRole('button', { name: 'Back to messages' }).click();
          else if (viewport.width < 500) await page.getByRole('navigation', { name: 'Mobile shortcuts' })
            .getByRole('link', { name: 'Messages' }).click();
          else await page.locator('a[href="/app/dms"],a[href="/app/dms/"]').filter({ visible:true }).first().click();
          await page.waitForURL(u => !u.pathname.endsWith(fixture.view.replace('/app','')));
          // Go back with browser history, not a document reload: drafts are intentionally memory-only.
          if (fixture.name === 'DM' && viewport.width < 500) {
            await page.locator('a[href="' + fixture.view + '"]').filter({ visible: true }).first().click();
          } else await page.goBack();
          await open();
          assert.equal(await input.inputValue(), uncertain);
          await press();
          await page.waitForFunction(() => [...document.querySelectorAll('textarea')].some(el => el.getAttribute('aria-label') === 'Reply in thread' && el.value === ''));
          assert.equal(await count(uncertain), 1, label + ': retry must not persist a duplicate');
          await fill(uncertain);
          await press();
          await page.waitForFunction(() => [...document.querySelectorAll('textarea')].some(el => el.getAttribute('aria-label') === 'Reply in thread' && el.value === ''));
          assert.equal(await count(uncertain), 2, label + ': deliberately sending the same text anew must still work');
          assert.equal(posted, 5);
          const pending = 'Confirmation arrives after reopening ' + label;
          scenario = 'delay';
          await fill(pending);
          await press();
          await Promise.race([delayedConfirmation, page.waitForTimeout(5000).then(() => { throw Error('Reply did not reach the server'); })]);
          await close();
          await open();
          assert.equal(await input.inputValue(), pending);
          releaseConfirm();
          await page.waitForFunction(() => [...document.querySelectorAll('textarea')].some(el => el.getAttribute('aria-label') === 'Reply in thread' && el.value === ''));
          assert.equal(await count(pending), 1);
          assert.equal(posted, 6);
          console.log('PASS ' + label + ': rejected draft survives; retry after committed-but-lost response does not duplicate; intentional repeat still works');
        } finally { await ctx.close(); }
      }
    }
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
