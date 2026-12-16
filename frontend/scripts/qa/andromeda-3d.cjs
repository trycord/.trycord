const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { chromium, devices } = require(process.env.QA_PLAYWRIGHT || 'playwright-core');

async function run() {
  assert.ok(process.env.CHROME_BIN, 'Set CHROME_BIN to a Chromium executable');
  const root = path.resolve(process.env.QA_PROJECT || path.join(__dirname,'../../..'));
  const dist = path.resolve(process.env.QA_DIST || path.join(root, 'frontend/dist'));
  const screenshots = path.resolve(process.env.QA_SCREENSHOTS || '/tmp/andromeda-phase1-shots');
  const port = Number(process.env.QA_PORT || 5463);
  const local = 'http://127.0.0.1:' + port;
  const { startInstance, registerUser } = require(path.join(root, 'backend/tests/helpers/instance'));
  const instance = await startInstance({ port, env: {
    TRYCORD_APP_MOUNT: '/app', TRYCORD_CLIENT_DIR: dist, TRYCORD_PUBLIC_URL: local, TRYCORD_API_URL: local,
    ADMIN_USERNAMES: 'phase_one_captain',
  } });
  let browser;
  try {
    await fs.mkdir(screenshots, { recursive: true });
    const captain = await registerUser(instance, 'phase_one_captain');
    const config = await captain.put('/api/admin/settings', {
      'activities.andromedaEnabled': true,
      'activities.andromedaSolo': true,
    });
    assert.equal(config.status, 200, JSON.stringify(config.data));
    const permitted = await captain.get('/api/voice/activities/andromeda/campaign/entry');
    assert.equal(permitted.status, 200, JSON.stringify(permitted.data));
    browser = await chromium.launch({
      executablePath: process.env.CHROME_BIN,
      args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-background-networking',
        ...(process.env.QA_WEBGPU ? ['--enable-unsafe-webgpu','--enable-features=Vulkan','--use-vulkan=swiftshader'] : [])],
    });
    for (const mobile of process.env.QA_DESKTOP_ONLY ? [false] : process.env.QA_MOBILE_ONLY ? [true] : [false, true]) {
      const profile = mobile ? 'landscape-touch' : 'desktop';
      const ctx = await browser.newContext(mobile
        ? { ...devices['iPhone 13'], viewport: { width: 844, height: 390 }, serviceWorkers: 'block' }
        : { viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
      try {
        await ctx.route('**/*', route => new URL(route.request().url()).origin === local ? route.continue() : route.abort());
        await ctx.routeWebSocket('**/*', socket => socket.close());
        if (process.env.QA_STALL_GPU) await ctx.addInitScript(() => {
          window.__aetherAdapterRequests = 0;
          Object.defineProperty(navigator, 'gpu', {
            configurable: true,
            value: { requestAdapter() { window.__aetherAdapterRequests++; return new Promise(() => {}); } },
          });
          const getContext = HTMLCanvasElement.prototype.getContext;
          HTMLCanvasElement.prototype.getContext = function(type, attrs, ...rest) {
            return getContext.call(this, type, type === 'webgl2' ? { ...attrs, preserveDrawingBuffer: true } : attrs, ...rest);
          };
        });
        const page = await ctx.newPage();
        page.setDefaultTimeout(10000);
        const errors = [];
        page.on('pageerror', err => errors.push(err.message));
        const game = page.getByRole('region', { name: 'Andromeda activity' });
        const button = name => game.getByRole('button', { name, exact: true });
        const nav = game.getByRole('region', { name: 'Three-dimensional space navigation' });
        const galaxy = game.getByRole('img', { name: '3D galaxy' });
        const stellar = game.getByRole('img', { name: '3D stellar system' });
        const canvasOf = view => view.locator('canvas').or(view.locator('xpath=self::canvas')).first();
        const take = type => page.screenshot({ path: path.join(screenshots, profile + '-' + type + '.png') });
        const canvasBackend = async view => {
          const canvas = canvasOf(view);
          await canvas.waitFor();
          await canvas.evaluate(el => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
          const renderer = await canvas.evaluate(el => el.closest('[data-renderer]')?.getAttribute('data-renderer')
            || el.parentElement?.querySelector('[data-renderer]')?.getAttribute('data-renderer'));
          assert.match(renderer || '', /webgl2|webgpu/i, 'An actual 3D GPU backend should be active');
          if(process.env.QA_REQUIRE_BACKEND)assert.equal(renderer,process.env.QA_REQUIRE_BACKEND);
          return renderer;
        };
        await page.goto(local + '/app/login?next=' + encodeURIComponent('/home/andromeda'));
        await page.getByLabel('Username or email').fill('phase_one_captain');
        await page.locator('input[autocomplete=current-password]').fill('correct-horse-battery');
        await page.getByRole('button', { name: 'Sign in', exact: true }).click();
        await page.waitForURL(/\/app\/home\/andromeda$/);
        if (process.env.QA_SYSTEMS) await game.getByRole('spinbutton', { name: 'Systems', exact: true }).fill(process.env.QA_SYSTEMS);
        if (process.env.QA_MINING) await game.getByRole('spinbutton',{name:'Rival empires',exact:true}).fill('0');
        await button('Start campaign').click();
        await nav.waitFor();
        const renderer = await canvasBackend(galaxy);
        if (process.env.QA_STALL_GPU) {
          assert.equal(renderer, 'webgl2');
          assert.equal(await page.evaluate(() => window.__aetherAdapterRequests), 1);
          const pixels = () => canvasOf(galaxy).evaluate(canvas => canvas.toDataURL('image/png'));
          const before = await pixels();
          // Activation is intentionally via the real camera control, not a direct renderer call.
          await button('Orbit right').click();
          await canvasBackend(galaxy);
          const after = await pixels();
          assert.notEqual(after, before, 'The recovered 3D scene must react to orbit input');
          await require('node:fs/promises').writeFile(path.join(screenshots, profile + '-gpu-stall-fallback.png'),
            Buffer.from(after.slice(after.indexOf(',') + 1), 'base64'));
          console.log('PASS', profile, 'a stalled GPU request fell back to an interactive WebGL2 scene');
          continue;
        }

        assert.equal(await game.getByRole('img', { name: /surveyed systems and your visible frontier/i }).count(), 0, 'Legacy 2D map must not be visible');
        if(process.env.QA_MINING){
          // Choose a valid frontier using the same fixed seed as the mounted test campaign,
          // then still exercise every player action through the real UI.
          const c=await import(path.join(__dirname,'../../../backend/src/services/activities/andromeda/campaign.mjs'));
          const seeded=c.createCampaign({seed:'Meridian',shape:'spiral',systemCount:50,rivals:0});
          const target=c.projectCampaign(seeded).systems.find(s=>s.visibility==='frontier');
          const id=String(target.id);
          const options=game.getByRole('combobox',{name:'Visible system'});
          const expand=async()=>{if(await button('Outliner').getAttribute('aria-expanded')==='false')await button('Outliner').click();};
          const month=button('Next month');
          const minerals=()=>game.locator('[title="Minerals stockpile"] strong').innerText().then(Number);
          const net=()=>game.locator('[title="Minerals stockpile"] small').innerText().then(Number);
          const panel=game.getByRole('group',{name:'Orbital mining'});
          await expand();await options.selectOption(id);
          assert.equal(await button('Open stellar system').isDisabled(),true);
          await game.getByRole('button',{name:/^Survey ·/}).click();
          await month.click();await month.click();
          await button('Open stellar system').click();
          await panel.getByText('Establish a colony here before building orbital infrastructure.').waitFor();
          await panel.getByRole('button',{name:'Select mineral deposit'}).click();
          await take('surveyed-deposit');
          await button('Return to galaxy').click();
          await expand();await game.getByRole('button',{name:/^Colonize ·/}).click();
          for(let i=0;i<3;i++)await month.click();
          await button('Open stellar system').click();
          if (mobile&&await button('Outliner').getAttribute('aria-expanded')==='true')await button('Outliner').click();
          const build=panel.getByRole('button',{name:'Build mining station'});
          assert.equal(await build.isDisabled(),true);
          await panel.getByRole('button',{name:'Select mineral deposit'}).click();
          await panel.getByLabel('Construction ship').selectOption('constructor-1');
          const base=await minerals();
          await build.click();
          assert.equal(await minerals(),base-10);
          await panel.getByText(/in transit · 60 days to the belt/).waitFor();
          await take('construction-transit');
          await month.click();await month.click();
          await panel.getByText(/under construction · 60 days left/).waitFor();
          await take('orbital-construction');
          await month.click();await month.click();
          await panel.getByText(/Forecast: \+\d+ minerals/).waitFor();
          await panel.getByRole('button',{name:'Inspect mining station'}).click();
          await canvasBackend(stellar);
          assert.equal(await game.getByRole('combobox',{name:'Celestial body'}).inputValue(),'orbital-mining');
          await take('operational-mining');
          await button('Economy').click();
          const accounting=game.getByRole('complementary',{name:'Economy'});
          await accounting.getByRole('list',{name:'Orbital mining production'}).getByText(/mining station/).waitFor();
          await accounting.getByText(/\+\d+ minerals · −4 energy/).waitFor();
          await take('mining-ledger');
          await accounting.getByRole('button',{name:'Close panel'}).click();
          const online=await net(),amount=await minerals();
          await panel.getByRole('button',{name:'Disable mining station'}).click();
          const disabled=await net();
          assert.ok(online-disabled>=10&&online-disabled<=16);
          await month.click();
          assert.equal(await minerals(),amount+disabled);
          await panel.getByRole('button',{name:'Enable mining station'}).click();
          await panel.getByText(/Forecast: \+\d+ minerals/).waitFor();
          await button('Save').click();await page.reload();await button('Load local save').click();
          await expand();await options.selectOption(id);await button('Open stellar system').click();
          await panel.getByRole('button',{name:'Disable mining station'}).waitFor();
          console.log('PASS',profile,'survey fog, assigned ship, travel, fabrication, 3D inspection, disable output, restart, save / reload');
          assert.deepEqual(errors,[]);
          continue;
        }

        const before = await canvasOf(galaxy).screenshot();
        await button('Orbit right').click();
        const after = await canvasOf(galaxy).screenshot();
        assert.notDeepEqual(before, after, 'Controlled orbit must visibly change canvas pixels');
        await take('galaxy-orbit');

        if(mobile&&await button('Outliner').getAttribute('aria-expanded')==='false')await button('Outliner').click();
        const system = game.getByRole('combobox', { name: 'Visible system' });
        if (process.env.QA_SAMPLE_FRAMES) {
          const orbit = button('Orbit right');
          const sample = await orbit.evaluate(el => new Promise(resolve => {
            const durations = [];
            const ticker = setInterval(() => el.click(), 65);
            let start, previous;
            requestAnimationFrame(function tick(now) {
              start ??= now;
              if (previous !== undefined) durations.push(now - previous);
              previous = now;
              if (now - start < 1200) requestAnimationFrame(tick);
              else {
                clearInterval(ticker);
                durations.sort((a,b) => a-b);
                resolve({ frames: durations.length, elapsed: now-start, median: durations[Math.floor(durations.length/2)],
                  p95: durations[Math.min(durations.length-1, Math.floor(durations.length*.95))] });
              }
            });
          }));
          console.log('SAMPLE', profile, renderer, (process.env.QA_SYSTEMS || '50') + ' generated systems',
            (await system.locator('option').count() - 1) + ' visible in selector',
            'Chromium animation-frame intervals during repeated orbit input (not GPU time)', JSON.stringify(sample));
        }
        if (process.env.QA_SAMPLE_ONLY) continue;
        const home = await system.inputValue();
        assert.ok(home);
        await button('Focus selected system').click();
        const alternate = await system.locator('option').evaluateAll((opts, original) =>
          opts.find(option => option.value && option.value !== original)?.value, home);
        assert.ok(alternate, 'Campaign should show a distinct system to select before raycasting');
        await system.selectOption(alternate);
        assert.notEqual(await system.inputValue(), home);
        await canvasOf(galaxy).evaluate(el => el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' }));
        if(mobile&&await button('Outliner').getAttribute('aria-expanded')==='true')await button('Outliner').click();
        const centered = await canvasOf(galaxy).boundingBox();
        assert.ok(centered);
        assert.equal(await canvasOf(galaxy).evaluate(el => {
          const box = el.getBoundingClientRect();
          return el === document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
        }), true, 'Canvas center should be a genuine pointer target');
        if (mobile) await page.touchscreen.tap(centered.x + centered.width / 2, centered.y + centered.height / 2);
        else await page.mouse.click(centered.x + centered.width / 2, centered.y + centered.height / 2);
        await page.waitForFunction(value => [...document.querySelectorAll('select')].some(el => el.closest('label')?.textContent?.startsWith('Visible system') && el.value === value), home);
        if(mobile&&await button('Outliner').getAttribute('aria-expanded')==='false')await button('Outliner').click();
        await take('galaxy-raycast');
        await button('Open stellar system').click();
        await canvasBackend(stellar);
        const bodies = game.getByRole('combobox', { name: 'Celestial body' });
        const bodyOptions = await bodies.locator('option').evaluateAll(options => options.map(o => o.value).filter(Boolean));
        assert.ok(bodyOptions.length > 1, 'Expected multiple actual stellar bodies');
        const previousBody = await bodies.inputValue();
        await bodies.selectOption(bodyOptions.find(value => value !== previousBody));
        assert.notEqual(await bodies.inputValue(), previousBody);
        await button('Focus selected body').click();
        await take('stellar-body');
        if (process.env.QA_SHIP_VISUALS) {
          const selected = await bodies.inputValue();
          const beforeResources = await game.locator('[aria-label="Resources"]').innerText();
          const beforeDate = await game.locator('time[aria-label="Campaign date"]').innerText();
          await button('Ship visuals').click();
          const preview = game.getByRole('img', { name: '3D ship visual preview' });
          await canvasBackend(preview);
          const previewCanvas = canvasOf(preview);
          const box = await previewCanvas.boundingBox();
          const clip = {x:Math.round(box.x+box.width*.36),y:Math.round(box.y+box.height*.40),
            width:Math.round(box.width*.31),height:Math.round(box.height*.18)};
          const picture = () => page.screenshot({clip});
          const idle = await picture();
          await button('Pulse volley').click();
          await page.waitForTimeout(170);
          const pulse = await picture();
          assert.equal(pulse.equals(idle), false, 'Pulse renders actual moving pixels');
          await take('ship-pulse');
          await button('Arc beam').click();
          await page.waitForTimeout(160);
          assert.equal((await picture()).equals(pulse), false, 'Beam renders distinct pixels');
          await take('ship-beam');
          await page.waitForTimeout(1900);
          assert.equal((await picture()).equals(idle), true, 'Expiry returns to the idle render');
          await button('Back to system').click();
          await canvasBackend(stellar);
          assert.equal(await bodies.inputValue(), selected);
          assert.equal(await game.locator('[aria-label="Resources"]').innerText(), beforeResources);
          assert.equal(await game.locator('time[aria-label="Campaign date"]').innerText(), beforeDate);
          console.log('PASS', profile, 'ship pulse / beam render and expire; system and campaign state unchanged');
        }
        if (process.env.QA_WEBGL_LOSS) {
          const selected = await bodies.inputValue();
          const canvas = canvasOf(stellar);
          assert.equal(await canvasBackend(stellar), 'webgl2');
          await canvas.evaluate(el => {
            el.dataset.lostCanvas = 'yes';
            const extension = el.getContext('webgl2')?.getExtension('WEBGL_lose_context');
            if (!extension) throw new Error('WEBGL_lose_context is unavailable');
            extension.loseContext();
          });
          await canvas.locator('xpath=self::canvas[not(@data-lost-canvas)]').waitFor();
          assert.equal(await canvasBackend(stellar), 'webgl2');
          assert.equal(await bodies.inputValue(), selected, 'Context recovery must preserve selection');
          await button('Focus selected body').click();
          await take('stellar-webgl-recovered');
        }


        await button('Return to galaxy').click();
        await galaxy.waitFor();
        assert.equal(await system.inputValue(), home);
        await button('Next month').click();
        const epoch = () => game.locator('time[aria-label="Campaign date"]').innerText();
        const savedRound = await epoch();
        assert.match(savedRound, /\d/);
        await button('Save').click();
        await game.getByText('Saved on this device.', { exact: true }).waitFor();
        await page.reload();
        await button('Load local save').click();
        await galaxy.waitFor();
        assert.equal(await epoch(), savedRound, 'Persisted campaign should reopen at its saved round');
        if (mobile && await button('Outliner').getAttribute('aria-expanded') === 'false') await button('Outliner').click();
        assert.equal(await system.inputValue(), home);
        await take('restored-campaign');
        assert.deepEqual(errors, [], 'No uncaught browser errors');
        console.log('PASS', profile, renderer, 'orbit pixels, raycast restored home, stellar body focus, same-campaign return and reload');
      } finally { await ctx.close(); }
    }
  } finally { if (browser) await browser.close(); await instance.stop(); }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
