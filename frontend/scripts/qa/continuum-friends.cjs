'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const { fork } = require('node:child_process');
const { once } = require('node:events');
const path = require('node:path');
const { chromium, devices } = require(process.env.QA_PLAYWRIGHT || 'playwright-core');
const root = path.resolve(__dirname, '../../..');
const { peerInstances, registerUser } = require(path.join(root, 'backend/tests/continuum/helpers'));

const peers = [];
async function peer(id) {
  const child = fork(path.join(root, 'backend/tests/continuum/social-instance.cjs'), [id],
    { stdio: ['ignore', 'ignore', 'inherit', 'ipc'] });
  const exit = once(child, 'exit');
  peers.push({ child, exit });
  return Promise.race([once(child, 'message').then(([answer]) => answer),
    exit.then(([code]) => { throw new Error('Trycord exited: ' + code); })]);
}

async function opened(browser, local, user, mobile = false) {
  const selection = mobile ? { ...devices['iPhone 13'], viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 }
    : { viewport: { width: 1280, height: 800 } };
  const context = await browser.newContext(selection);
  try {
    await context.route(url => url.origin !== local, route => route.abort());
    await context.addInitScript(({ origin, token }) => {
      localStorage.setItem('trycord.backendUrl', origin);
      localStorage.setItem('trycord.token.' + origin, token);
    }, { origin: local, token: user.token });
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    await page.goto(local + '/app/friends');
    await page.getByRole('tab', { name: 'Add friend', exact: true }).click();
    return { page, context, panel: page.getByRole('region', { name: 'Cross-instance friends' }) };
  } catch (e) { await context.close(); throw e; }
}

(async () => {
  let browser;
  try {
    const a = await peer('qa-continuum-a');
    const b = await peer('qa-continuum-b');
    const adminA = await registerUser(a, 'operator');
    const adminB = await registerUser(b, 'operator');
    const alice = await registerUser(a, 'test_alice');
    const bob = await registerUser(b, 'test_bob');
    await peerInstances(a, b, adminA, adminB);
    for (const admin of [adminA, adminB]) {
      const result = await admin.put('/api/admin/settings', {'continuum.crossInstanceFriends': true, __confirm: true});
      assert.equal(result.status, 200);
    }
    browser = await chromium.launch({ executablePath: process.env.CHROME_BIN, args: ['--no-sandbox'] });
    const aliceUi = await opened(browser, a.baseUrl, alice);
    const bobUi = await opened(browser, b.baseUrl, bob, true);
    for (const ui of [aliceUi, bobUi]) {
      await ui.panel.getByRole('button', { name: 'Opt in to cross-instance friends' }).click();
      await ui.panel.getByLabel('Your friend address (share privately)').waitFor();
    }
    const bobAddress = await bobUi.panel.getByLabel('Your friend address (share privately)').inputValue();
    const [instanceId, userId] = bobAddress.split(' / ');
    assert.equal(instanceId, 'qa-continuum-b');
    assert.equal(userId, bob.user.id);
    await aliceUi.panel.getByLabel('Their friend address').fill(bobAddress);
    await aliceUi.panel.getByRole('button', { name: 'Send cross-instance request' }).click();
    await aliceUi.panel.getByText('The other instance received your request.').waitFor();
    await bobUi.panel.getByRole('button', { name: 'Refresh cross-instance friends' }).click();
    await bobUi.panel.getByRole('button', { name: 'Accept', exact: true }).click();
    await bobUi.panel.getByText('Friend', { exact: true }).waitFor();
    await aliceUi.panel.getByRole('button', { name: 'Refresh cross-instance friends' }).click();
    await aliceUi.panel.getByText('Friend', { exact: true }).waitFor();
    if (process.env.QA_SCREENSHOTS) {
      await fs.mkdir(process.env.QA_SCREENSHOTS, { recursive: true });
      // Only generated fixture accounts and random QA-only IDs are visible.
      await aliceUi.page.screenshot({path: path.join(process.env.QA_SCREENSHOTS, 'continuum-friends-desktop.png')});
      await bobUi.page.screenshot({path: path.join(process.env.QA_SCREENSHOTS, 'continuum-friends-touch.png')});
    }
    await aliceUi.panel.getByRole('button', { name: 'Remove', exact: true }).click();
    await aliceUi.page.getByRole('dialog').getByRole('button', { name: 'Remove friend', exact: true }).click();
    await aliceUi.panel.getByText('No cross-instance friends or requests.').waitFor();
    await bobUi.panel.getByRole('button', { name: 'Refresh cross-instance friends' }).click();
    await bobUi.panel.getByText('No cross-instance friends or requests.').waitFor();
    assert.equal(await aliceUi.panel.getByRole('button', { name: 'Message', exact: true }).count(), 0);
    assert.ok(await bobUi.panel.evaluate(el => el.scrollWidth <= el.clientWidth + 2), 'mobile panel stays within its column');
    console.log('PASS: two real mounted Trycord instances; both opted in, addressed request, mobile accept, desktop remove and remote refresh.');
  } finally {
    await browser?.close();
    await Promise.all(peers.map(async ({child, exit}) => {
      if (child.connected) child.send('stop');
      const timer = setTimeout(() => child.kill('SIGTERM'), 5000);
      try { await exit; } finally { clearTimeout(timer); }
    }));
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
