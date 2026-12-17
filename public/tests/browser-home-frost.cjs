const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs/promises');
const { chromium } = require('playwright-core');
const { startInstance } = require('../../backend/tests/helpers/instance');
const port = Number(process.env.QA_PORT || 10573);
const url = 'http://127.0.0.1:' + port;
const out = process.env.QA_SCREENSHOTS;
const editionKey = 'trycord.homeEdition.v1';

(async () => {
  const instance = await startInstance({ port, env: { TRYCORD_PUBLIC_URL: url, TRYCORD_API_URL: url, TRYCORD_TURN_PORT: String(port + 4000) } });
  let browser;
  try {
    browser = await chromium.launch({ executablePath: process.env.CHROME_BIN, args: ['--no-sandbox'] });
    if (out) await fs.mkdir(out, { recursive: true });
    // Select the old fallback as an alternate and verify it actually animates.
    const animated = await browser.newPage({ reducedMotion: 'no-preference' });
    await animated.addInitScript(() => { Math.random = () => .46; });
    await animated.goto(url + '/');
    const headline = animated.locator('#ember-title');
    assert.equal(await headline.getAttribute('aria-label'), 'A community you can host.');
    assert.ok(await headline.locator('.workbench-type-pending').count());
    await animated.waitForFunction(() => document.getElementById('ember-title').childElementCount === 0);
    assert.equal(await headline.textContent(), 'A community you can host.');
    await animated.waitForFunction(() => {
      const title = document.getElementById('ember-title');
      return title.getAttribute('aria-label') !== 'A community you can host.' &&
        !!title.querySelector('.workbench-type-pending');
    }, undefined, { timeout: 5000 });
    await animated.waitForFunction(() => document.getElementById('ember-title').childElementCount === 0);
    assert.notEqual(await headline.textContent(), 'A community you can host.');
    await animated.close();
    console.log('PASS visible headline animates on arrival and changes once');
    for (const profile of [
      { name: 'desktop', viewport: { width: 1440, height: 900 }, colorScheme: 'dark', roll: 0.00005 },
      { name: 'phone', viewport: { width: 390, height: 844 }, colorScheme: 'light', roll: 0.00004999 },
      { name: 'desktop-frost', viewport: { width: 1440, height: 900 }, colorScheme: 'dark', roll: 0.00004999 },
    ]) {
      const ctx = await browser.newContext({ viewport: profile.viewport, colorScheme: profile.colorScheme, reducedMotion: 'reduce', hasTouch: profile.name === 'phone' });
      await ctx.route(u => u.origin !== url, r => r.abort());
      await ctx.addInitScript(({ roll }) => { Math.random = () => roll; }, { roll: profile.roll });
      const page = await ctx.newPage();
      await page.goto(url + '/');
      const home = page.locator('[data-home-experience]');
      const start = page.getByRole('link', { name: 'Try Trycord', exact: true });
      const selfHost = page.getByRole('link', { name: 'Self-host Trycord', exact: true });
      const revert = page.getByRole('button', { name: 'Back to Ember' });
      await home.waitFor();
      const eyebrow = page.locator('#ember-title');
      assert.equal(await eyebrow.locator('span').count(), 0, 'reduced-motion renders plain text');
      if (profile.name === 'desktop') {
        const staticLine = await eyebrow.textContent();
        await page.waitForTimeout(3000);
        assert.equal(await eyebrow.textContent(), staticLine, 'reduced-motion does not rotate');
      }
      assert.equal(await home.locator('.workbench-label').count(), 0, 'old eyebrow must be gone');
      assert.ok(await start.isVisible() && await selfHost.isVisible());
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      const isFrost = profile.roll < 0.00005;
      assert.equal(await home.getAttribute('data-home-edition'), isFrost ? 'frost' : null);
      assert.equal(await revert.isVisible(), isFrost);
      if (out) await page.screenshot({path: path.join(out, profile.name + '.png')});
      const savedTheme = await page.locator('html').getAttribute('data-theme');
      await page.reload();
      assert.equal(await home.getAttribute('data-home-edition'), isFrost ? 'frost' : null);
      if (isFrost) {
        await revert.focus();
        await page.keyboard.press('Enter');
        assert.equal(await home.getAttribute('data-home-edition'), null);
        assert.equal(await revert.isVisible(), false);
        assert.equal(await page.evaluate(() => document.activeElement?.id), 'ember-title');
        assert.equal(await page.locator('html').getAttribute('data-theme'), savedTheme);
        assert.equal(await page.evaluate(key => sessionStorage.getItem(key), editionKey), 'ember');
        await page.reload();
        assert.equal(await home.getAttribute('data-home-edition'), null, 'dismissed variant never rerolls on tab reload');
      }
      console.log('PASS', profile.name, isFrost ? 'Frost, keyboard revert and reload' : 'threshold exclusion');
      await ctx.close();
    }
  } finally { await browser?.close(); await instance.stop(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
