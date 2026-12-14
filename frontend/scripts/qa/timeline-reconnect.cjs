const assert = require('node:assert/strict');
const { chromium, devices } = require('playwright-core');
const root = 'http://127.0.0.1:' + (process.env.QA_PORT || '10021');
const wsOrigin = root.replace(/^http/, 'ws');
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
async function req(method, route, body, token) {
  const res = await fetch(root + route, {
    method, headers: { 'Content-Type': 'application/json', ...(token && { Authorization: 'Bearer ' + token }) },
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
async function until(fn, timeout = 12000) {
  const stop = Date.now() + timeout;
  while (!fn()) {
    if (Date.now() > stop) throw new Error('Gateway did not attempt reconnection');
    await sleep(50);
  }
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
  const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN, args: ['--no-sandbox'] });
  const errors = [];
  try {
    for (const fixture of fixtures) {
      const post = (body, sender = writer) => req('POST', fixture.endpoint, { content: body }, sender.token);
      for (let i=0; i<85; i++) await post(
        'Fixture ' + i + ': ' + 'A synthetic paragraph to give the timeline several lines. '.repeat(5 + (i % 5)),
        i % 4 ? writer : reader);
      for (const viewport of [devices['iPhone 13'].viewport, { width: 1440, height: 900 }]) {
        const ctx = await browser.newContext({ ...(viewport.width < 500 ? devices['iPhone 13'] : {}), viewport, reducedMotion: 'reduce' });
        try {
          let offline = false, socket, attempts = 0;
          await ctx.routeWebSocket(u => u.origin === wsOrigin && u.searchParams.has('ticket'), ws => {
            attempts++;
            if (offline) { void ws.close({ code: 1012 }); return; }
            socket = ws;
            ws.connectToServer();
          });
          await ctx.addInitScript(({ root, token }) => {
            localStorage.setItem('trycord.backendUrl', root);
            localStorage.setItem('trycord.token.' + root, token);
          }, { root, token: reader.token });
          const page = await ctx.newPage();
          page.setDefaultTimeout(7500);
          page.on('pageerror', e => errors.push(e.message));
          await page.goto(root + fixture.view);
          await page.getByText(/^Fixture 84:/).waitFor();
          const scroller = page.locator('.tb-convo-scroll');
          // Save a genuinely visible message relative to the scroller.
          await scroller.evaluate(el => { el.scrollTop = Math.floor(el.scrollHeight * .42); });
          const jump = page.getByRole('button', { name: /Back to latest/ });
          await jump.waitFor();
          const anchor = await scroller.evaluate(el => {
            const box = el.getBoundingClientRect();
            const row = [...el.querySelectorAll('[data-chat-message]')].find(x => {
              const r = x.getBoundingClientRect();
              return r.top >= box.top && r.bottom <= box.bottom;
            });
            if (!row) throw new Error('No visible row to anchor');
            return { id: row.dataset.chatMessage, y: row.getBoundingClientRect().top - box.top };
          });
          const assertAnchored = async action => {
            const y = await scroller.evaluate((el, id) => {
              const row = [...el.querySelectorAll('[data-chat-message]')].find(x => x.dataset.chatMessage === id);
              return row ? row.getBoundingClientRect().top - el.getBoundingClientRect().top : null;
            }, anchor.id);
            assert.ok(y !== null && Math.abs(y - anchor.y) <= 2, action + ': original visible row jumped (' + anchor.y + ' → ' + y + ')');
          };
          const loaded = await page.locator('[data-chat-message]').count();
          // Activate the existing paging button without scrolling to it first,
          // representing a reader who scrolls away while the response is pending.
          await page.getByRole('button', { name: 'Load earlier messages' }).evaluate(el => el.click());
          await page.waitForFunction(count => document.querySelectorAll('[data-chat-message]').length > count, loaded);
          try { await assertAnchored('prepend history'); } catch (e) { if (!process.env.QA_RECORD_ANCHOR) throw e; console.log(e.message); }
          await until(() => !!socket);
          const live = 'Live while reading ' + viewport.width;
          await post(live);
          await page.getByText(live, { exact: true }).waitFor({ state: 'attached' });
          try { await assertAnchored('incoming live message'); } catch (e) { if (!process.env.QA_RECORD_ANCHOR) throw e; console.log(e.message); }
          console.log('PASS ' + fixture.name + ' ' + viewport.width + ': pagination and realtime preserve the visible row');

          offline = true;
          await socket.close({ code: 1012 });
          const dropped = attempts;
          await until(() => attempts > dropped);
          const gap = 'Offline gap ' + viewport.width;
          await post(gap);
          const extras = fixture.name === 'DM' && viewport.width === 1440 ? 54 : 0;
          for (let i=0; i<extras; i++) await post(gap + ' extra ' + i);
          offline = false;
          const restored = attempts;
          await until(() => attempts > restored && !!socket);
          // A new broadcast proves this is the rejoined real gateway, not a reload.
          const again = 'Live again ' + viewport.width;
          await sleep(350);
          await post(again);
          await page.getByText(again, { exact: true }).waitFor({ state: 'attached' });
          const missed = page.getByText(gap, { exact: true });
          await missed.waitFor({ state: 'attached' }).catch(() => { throw new Error(fixture.name + ' did not retrieve the message missed offline'); });
          assert.equal(await missed.count(), 1);
          if (extras) {
            const tail = page.getByText(gap + ' extra ' + (extras - 1), { exact: true });
            await tail.waitFor({ state: 'attached' });
            assert.equal(await tail.count(), 1);
          }
          await assertAnchored('offline catch-up');
          await jump.click();
          assert.ok(await scroller.evaluate(el => el.scrollHeight - el.clientHeight - el.scrollTop <= 2));
          console.log('PASS ' + fixture.name + ' ' + viewport.width + ': reconnect recovers ' + (extras + 1) + ' missed message(s) once without jumping');
        } finally { await ctx.close(); }
      }
    }
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
