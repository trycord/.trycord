const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium, devices } = require(process.env.QA_PLAYWRIGHT || 'playwright-core');
const root = path.join(__dirname, '../../..');
const { startInstance, registerUser } = require(path.join(root, 'backend/tests/helpers/instance'));

(async () => {
  const instance = await startInstance({ env: {
    TRYCORD_APP_MOUNT: '/app',
    TRYCORD_CLIENT_DIR: path.join(root, 'frontend/dist'),
    ADMIN_USERNAMES: 'dashboard_test_admin',
  } });
  let browser;
  try {
    const owner = await registerUser(instance, 'dashboard_test_admin');
    const member = await registerUser(instance, 'dashboard_test_member');
    assert.equal((await member.put('/api/admin/settings', {'voice.dmVideo':true})).status,403);
    browser = await chromium.launch({ executablePath: process.env.CHROME_BIN || undefined, args: ['--no-sandbox'] });
    const target = instance.baseUrl + '/app/admin/settings?area=features';
    async function open(spec) {
      const session = await browser.newContext(spec);
      await session.route(url => url.origin !== instance.baseUrl, route => route.abort());
      await session.addInitScript(({token, url}) => {
        localStorage.setItem('trycord.backendUrl', url);
        localStorage.setItem('trycord.token.' + url, token);
      }, { token: owner.token, url: instance.baseUrl });
      const page = await session.newPage();
      assert.equal((await page.goto(target)).status(), 200);
      return page;
    }
    const mobile = await open(devices['iPhone 13']);
    const desktop = await open({ viewport: { width: 1440, height: 900 } });
    const group = page => page.getByRole('region', {name:'Community and messaging', exact:true});
    const states = [['@everyone mentions', true], ['Personal Spaces', false], ['One-to-one DM video calls', false]];
    for (const page of [mobile, desktop]) {
      await group(page).waitFor();
      for (const [label, expected] of states) {
        const input = group(page).getByRole('switch', {name:label, exact:true});
        assert.equal(await input.isChecked(), expected);
        const box = await input.boundingBox();
        assert.ok(box && box.x >= 0 && box.x + box.width <= page.viewportSize().width, label + ' horizontally clipped');
      }
    }
    if (process.env.ADMIN_FEATURE_CAPTURE) {
      for (const [page, name] of [[mobile, 'Mobile'], [desktop, 'Desktop']]) {
        await group(page).screenshot({path: path.join(process.env.ADMIN_FEATURE_CAPTURE, 'Trycord-Admin-Feature-Switches-' + name + '.png')});
      }
    }
    for (const [index, [label, initial]] of states.entries()) {
      const editor = index % 2 ? desktop : mobile;
      const observer = index % 2 ? mobile : desktop;
      const input = group(editor).getByRole('switch', {name:label, exact:true});
      await input.click();
      await group(editor).getByRole('button',{name:'Save ' + label.toLowerCase(), exact:true}).click();
      await editor.getByText(label + ' saved.', {exact:true}).waitFor();
      await observer.reload();
      const observed = group(observer).getByRole('switch',{name:label, exact:true});
      await observed.waitFor();
      assert.equal(await observed.isChecked(), !initial, label + ' did not persist across views');
      await group(observer).getByRole('button',{name:'Reset ' + label.toLowerCase(), exact:true}).click();
      await observer.getByRole('dialog').getByRole('button',{name:'Reset setting',exact:true}).click();
      await observer.getByText(label + ' reset.', {exact:true}).waitFor();
      await editor.reload();
      await input.waitFor();
      assert.equal(await input.isChecked(), initial, label + ' did not restore its default');
    }
    console.log('PASS desktop/mobile dashboard saves and resets all three switches against a disposable database; non-admin writes refused');
  } finally { await browser?.close(); await instance.stop(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
