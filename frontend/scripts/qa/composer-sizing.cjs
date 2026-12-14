const assert = require('node:assert/strict');
const { chromium, devices } = require('playwright-core');
const root = 'http://127.0.0.1:' + (process.env.QA_PORT || '10021');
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
      for (let i=0;i<38;i++) await req('POST', fixture.endpoint, {content: 'Draft fixture '+i}, writer.token);
      for (const viewport of [devices['iPhone 13'].viewport, { width: 1440, height: 900 }]) {
        const ctx = await browser.newContext({ ...(viewport.width < 500 ? devices['iPhone 13'] : {}), viewport });
        try {
          const label = fixture.name + ' ' + viewport.width;
          await ctx.addInitScript(({ root, token, fallback }) => {
            if (fallback) {
              const supports = CSS.supports.bind(CSS);
              CSS.supports = (...args) => args[0] === 'field-sizing' ? false : supports(...args);
            }
            localStorage.setItem('trycord.backendUrl', root);
            localStorage.setItem('trycord.token.' + root, token);
          }, { root, token: reader.token, fallback: process.env.QA_COMPOSER_FALLBACK === '1' });
          const page = await ctx.newPage();
          page.setDefaultTimeout(7500);
          page.on('pageerror', e => errors.push(e.message));
          await page.goto(root + fixture.view);
          if (process.env.QA_COMPOSER_FALLBACK === '1') {
            await page.addStyleTag({content: '.tb-composer-input { field-sizing: fixed !important; }'});
          }
          await page.locator('.tb-convo-history').waitFor();
          const input = page.locator('.tb-composer-input');
          const submit = page.locator('.tb-composer-submit');
          await page.getByText('Draft fixture 37', { exact: true }).waitFor();
          const scroller = page.locator('.tb-convo-scroll');
          const gap = () => scroller.evaluate(el => el.scrollHeight - el.scrollTop - el.clientHeight);
          const height = () => input.evaluate(el => el.offsetHeight);
          const base = await height();
          await input.fill('Words that must wrap across lines without a newline. '.repeat(27));
          assert.ok(await height() > base + 14, label + ': wrapping should also grow the textarea');
          await input.fill('');
          await input.press('End');
          await input.pressSequentially('First line');
          await input.press(viewport.width < 500 ? 'Enter' : 'Shift+Enter');
          await input.pressSequentially('Second line');
          await input.press('Shift+Enter');
          await input.pressSequentially('Third line');
          assert.equal(await input.inputValue(), 'First line\nSecond line\nThird line');
          assert.ok(await height() > base + 14, label + ': textarea must grow');
          await page.waitForFunction(() => {
            const e = document.querySelector('.tb-convo-scroll');
            return e.scrollHeight - e.scrollTop - e.clientHeight <= 2;
          });
          const at = () => scroller.evaluate(el => el.scrollTop);
          await scroller.evaluate(el => { el.scrollTop = Math.floor(el.scrollHeight / 3); });
          await page.getByRole('button', { name: /Back to latest/ }).waitFor();
          const anchor = await at();
          const draft = Array.from({length: 28}, (_, i) => 'Draft line ' + i).join('\n');
          await input.fill(draft);
          await input.press('Control+End');
          assert.ok(await input.evaluate(el => el.scrollHeight > el.clientHeight && el.scrollTop > 0), 'textarea must scroll internally');
          assert.ok(await height() <= (viewport.width < 500 ? 112 : 180), 'textarea must respect its cap');
          assert.ok(Math.abs(await at() - anchor) <= 2, label + ': older reading position changed');
          assert.ok(await gap() > 5);
          for (const control of [submit, page.getByRole('button', {name:'Attach a file'})]) {
            assert.ok(await control.evaluate(el => {
              const r = el.getBoundingClientRect();
              return r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth &&
                el.contains(document.elementFromPoint((r.left+r.right)/2, (r.top+r.bottom)/2));
            }), label + ': controls must remain reachable');
          }
          await input.press('Tab');
          assert.equal(await submit.evaluate(el => el === document.activeElement), true);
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
          assert.equal(await input.inputValue(), draft);
          assert.ok(await height() > base + 14, 'restored draft must be expanded');
          await input.fill('');
          assert.ok(Math.abs(await height() - base) <= 1, 'empty draft must shrink');
          console.log('PASS ' + label + ': wrapping, capped scrolling, controls, draft, reading position');
        } finally { await ctx.close(); }
      }
    }
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
