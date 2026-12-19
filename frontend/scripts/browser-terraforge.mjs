import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { startInstance, registerUser } from '../../backend/tests/helpers/instance.js';
import { CLIENT, freePort, harness, wait } from './browser-harness.mjs';

const liveBackend = process.argv.includes('--backend');
const shotDir = process.argv.slice(2).find(arg => !arg.startsWith('-'));
const fixturePassword = 'correct-horse-battery';
let run, instance, server;
try {
  if (liveBackend) {
    instance = await startInstance({ client: false, publicSite: false, env: { ALLOW_TEST_HOOKS: 'false' } });
    await registerUser(instance, 'first_digger');
    await registerUser(instance, 'second_digger');
    process.env.TRYCORD_DEV_API = instance.baseUrl;
  }
  process.env.VITE_TERRAFORGE_PREVIEW = '1';
  const port = await freePort(5198);
  server = await createServer({ root: CLIENT, server: { host: '127.0.0.1', port, strictPort: true, hmr: false } });
  await server.listen();
  run = await harness(await freePort(9372), { softwareWebGL: true, liveBackend });
  const { page } = run;
  const origin = 'http://127.0.0.1:' + port;
  const url = origin + '/home/terraforge';
  if (!liveBackend) await page.send('Page.addScriptToEvaluateOnNewDocument', {
    source: 'try { localStorage.setItem("trycord.token." + location.origin, "harness-token"); } catch {}',
  });
  const desktop = { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false };
  await page.send('Emulation.setDeviceMetricsOverride', desktop);

  async function until(expression, label, timeout = 9000) {
    for (const end = Date.now() + timeout; Date.now() < end;) {
      const result = await page.evaluate('return (' + expression + ');').catch(() => undefined);
      if (result) return result;
      await wait(100);
    }
    const error = await page.evaluate('return {text:document.body.innerText.slice(0,1200),errors:window.__trycordErrors}').catch(() => null);
    throw new Error(label + ': ' + JSON.stringify(error));
  }

  async function click(text, touch = false) {
    const point = await until(`(() => {
      const candidates = [...document.querySelectorAll('button')];
      const button = candidates.find(b => b.textContent.trim() === ${JSON.stringify(text)} && !b.disabled && !b.closest('[inert]') && b.getBoundingClientRect().width);
      if (!button) return null;
      const r = button.getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    })()`, text + ' must be usable');
    if (touch) {
      await page.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });
      await wait(55);
      await page.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    } else {
      await page.send('Input.dispatchMouseEvent', { ...point, type: 'mousePressed', button: 'left', clickCount: 1 });
      await page.send('Input.dispatchMouseEvent', { ...point, type: 'mouseReleased', button: 'left', clickCount: 1 });
    }
  }

  async function signInAs(username) {
    await page.send('Page.navigate', { url: origin + '/login?next=/home/terraforge' });
    await until("!!document.querySelector('input[autocomplete=username]')", 'Actual app sign-in form');
    for (const [type, value] of [['username', username], ['current-password', fixturePassword]]) {
      await page.evaluate(`document.querySelector('input[autocomplete="${type}"]').focus(); return true;`);
      await page.send('Input.insertText', { text: value });
    }
    await click('Sign in');
    await until("location.pathname === '/home/terraforge' && !document.querySelector('input[autocomplete=username]')",
      'Real account signed in and routed to Terraforge');
  }

  async function signOutForSwitch() {
    // Use real logout and remove only this disposable session's token. Leave
    // both account-scoped worlds untouched in the same browser origin.
    const loggedOut = await page.evaluate(`const key = 'trycord.token.' + location.origin;
      return fetch('/api/auth/logout', {method:'POST', headers:{authorization:'Bearer ' + localStorage.getItem(key)}})
        .then(answer => { if (!answer.ok) return answer.status; localStorage.removeItem(key); return 200; });`);
    assert.equal(loggedOut, 200, 'sandbox account was actually signed out');
  }

  async function count(id) {
    return await page.evaluate(`return Number(document.querySelector('[data-count="${id}"]').textContent);`);
  }

  async function screenshot(name) {
    if (!shotDir) return;
    await mkdir(shotDir, { recursive: true });
    const output = await page.send('Page.captureScreenshot', { format: 'png' });
    await writeFile(join(shotDir, name), Buffer.from(output.data, 'base64'));
  }

  async function verifyViewport(width, height) {
    const bounds = await until(`(() => {
      const panel = document.querySelector('[aria-label="Terraforge game viewport"]');
      const scene = document.querySelector('.tf-ground canvas');
      if (!panel || !scene || panel.querySelector('[data-screen="menu"]')) return null;
      const a = panel.getBoundingClientRect();
      const b = scene.getBoundingClientRect();
      return [a.x,a.y,a.width,a.height,b.x,b.y,b.width,b.height];
    })()`, 'Game-owned viewport and live canvas', 25000);
    assert.deepEqual(bounds, [0, 0, width, height, 0, 0, width, height]);
  }

  async function key(key, code) {
    await page.send('Input.dispatchKeyEvent', { type: 'keyDown', key, code });
    await page.send('Input.dispatchKeyEvent', { type: 'keyUp', key, code });
  }

  async function lookDown() {
    await page.evaluate("document.querySelector('.tf-ground').focus(); return true;");
    for (let n = 0; n < 26; n++) await key('PageDown', 'PageDown');
  }

  const statusText = expression => "document.querySelector('.tf-status')?.textContent === " + JSON.stringify(expression);
  if (liveBackend) await signInAs('first_digger');
  else await page.send('Page.navigate', { url });
  await verifyViewport(desktop.width, desktop.height);
  await screenshot('terraforge-first-person-desktop.png');
  assert.equal(await count(1), 0);
  // Real click captures the mouse; a pointer turn is later released before using HUD.
  await page.send('Input.dispatchMouseEvent', { type: 'mousePressed', x:720, y:430, button:'left', clickCount:1 });
  await page.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x:720, y:430, button:'left', clickCount:1 });
  await until("document.pointerLockElement === document.querySelector('.tf-ground')", 'Desktop pointer lock');
  await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x:765, y:430 });
  await page.evaluate("document.exitPointerLock(); return true;");
  await until('document.pointerLockElement === null', 'Pointer released');
  await lookDown();
  await wait(300);

  for (let n = 0; n < 16 && await count(1) < 2; n++) {
    await click('Use center aim');
    await wait(340);
  }
  assert.ok(await count(1) >= 2, 'two stone blocks were mined from the first-person shaft');
  const before = await count(1);
  await click('Craft brick · 2 stone');
  assert.equal(await count(1), before - 2);
  assert.equal(await count(6), 1);
  await click('Use center aim');
  await until(statusText('Move back before placing there.'), 'Body cannot be enclosed by the placed block');
  await page.evaluate("document.querySelector('.tf-ground').focus(); return true;");
  await key(' ', 'Space');
  await wait(290);
  await key('f', 'KeyF');
  await until(statusText('Placed forge brick.'), 'Jump placed the brick below the body');
  assert.equal(await count(6), 0);

  await page.send('Page.reload', {});
  await until("document.querySelector('.tf-save')?.textContent === 'Local save restored.'", 'Browser loaded the local save');
  await verifyViewport(desktop.width, desktop.height);
  assert.equal(await count(1), before - 2);
  assert.equal(await count(6), 0);
  await lookDown();
  await click('Use center aim');
  await until(statusText('Mined forge brick.'), 'Persisted brick is still under the player');
  assert.equal(await count(6), 1);
  await wait(400);

  // Reload to neutral view, then aim down using a real touch drag, not keys.
  await page.send('Page.reload', {});
  await page.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await page.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await verifyViewport(390, 844);
  await screenshot('terraforge-first-person-mobile.png');
  assert.equal(await page.evaluate(`const nav = document.querySelector('.tf-nav').getBoundingClientRect();
    const tools = document.querySelector('.tf-tools').getBoundingClientRect();
    return nav.bottom < tools.top;`), true, 'touch controls must not overlap the inventory');
  await page.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{x:180,y:200}] });
  for (const y of [265, 330, 395, 460]) {
    await page.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{x:180,y}] });
  }
  await page.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await wait(380);
  await click('Place mode', true);
  await until("[...document.querySelectorAll('button')].some(b=>b.textContent === 'Place mode' && b.getAttribute('aria-pressed') === 'true')", 'Touch selected place mode');
  await click('Use center aim', true);
  await until(statusText('Move back before placing there.'), 'Finger drag aimed down at feet');
  await click('Jump', true);
  await wait(190);
  await click('Use center aim', true);
  await until(statusText('Placed forge brick.'), 'Touch jump and placement');
  assert.equal(await count(6), 0);

  // The canned API answers are fine for this local-only game, but the
  // off-disk history shim is unnecessary for the actual Vite app route.
  if (!liveBackend) await page.evaluate('history.pushState = History.prototype.pushState.bind(history); return true;');
  await click('Menu', true);
  await click('Exit Terraforge', true);
  await until("location.pathname === '/home/activities' && !document.querySelector('.tf-viewport')", 'Exit returned to the Activities directory');
  if (liveBackend) {
    await page.send('Emulation.setTouchEmulationEnabled', { enabled: false });
    await page.send('Emulation.setDeviceMetricsOverride', desktop);
    await signOutForSwitch();
    await signInAs('second_digger');
    await verifyViewport(desktop.width, desktop.height);
    await until("document.querySelector('.tf-save')?.textContent === 'Edits are saved on this browser.'",
      "Second account did not inherit the first account's save");
    assert.equal(await count(2), 0, 'second account does not inherit loam from the first account');
    await lookDown();
    await click('Use center aim');
    await until(statusText('Mined moss.'),
      'Untouched initial terrain remains in the second account');
    assert.equal(await count(6), 0, 'second account does not inherit the crafted brick');
    await signOutForSwitch();
    await signInAs('first_digger');
    await verifyViewport(desktop.width, desktop.height);
    await until("document.querySelector('.tf-save')?.textContent === 'Local save restored.'",
      "First account's own save comes back on sign-in");
    await lookDown();
    await click('Use center aim');
    await until(statusText('Mined forge brick.'),
      "First account's saved construction outlasted the account switch");
  }
  console.log('PASS: ' + (liveBackend ? 'real disposable backend and two isolated accounts; ' : 'signed-in fixture; ')
    + 'mounted first-person app, desktop pointer lock, mine/craft/jump/place, reload, touch drag/jump/place and exit.');
} finally {
  try { await run?.shutdown(); }
  finally { try { await server?.close(); } finally { await instance?.stop(); } }
}
