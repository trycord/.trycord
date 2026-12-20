'use strict';

// Run after the ordinary frontend build and backend npm install. Boot fresh
// local copies of the production entrypoints; don't modify this checkout's DB.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { randomBytes } = require('node:crypto');
const { setTimeout: delay } = require('node:timers/promises');

const root = path.resolve(__dirname, '../..');
const marker = /<meta name="trycord-auth" content="app"/;

async function freePort() {
  const probe = net.createServer();
  probe.listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const port = probe.address().port;
  await new Promise(resolve => probe.close(resolve));
  return port;
}

async function boot(layout, name, extra, verify, entry = 'server.js') {
  const sandbox = await fs.mkdtemp(path.join(os.tmpdir(), 'trycord-first-start-'));
  const backend = path.join(sandbox, 'backend');
  let child;
  try {
    await fs.mkdir(backend);
    await fs.cp(path.join(root, 'backend/src'), path.join(backend, 'src'), { recursive: true });
    await fs.copyFile(path.join(root, 'backend/package.json'), path.join(backend, 'package.json'));
    await fs.symlink(path.join(root, 'backend/node_modules'), path.join(backend, 'node_modules'), 'junction');
    await fs.symlink(path.join(root, 'public'), path.join(sandbox, 'public'), 'junction');
    if (layout === 'packaged') {
      // Docker copies frontend/dist to frontend/ in its runtime image.
      await fs.symlink(path.join(root, 'frontend/dist'), path.join(sandbox, 'frontend'), 'junction');
    } else if (layout === 'checkout') {
      await fs.mkdir(path.join(sandbox, 'frontend'));
      await fs.symlink(path.join(root, 'frontend/dist'), path.join(sandbox, 'frontend/dist'), 'junction');
    } else {
      await fs.mkdir(path.join(sandbox, 'frontend'));
      await fs.writeFile(path.join(sandbox, 'frontend/index.html'), '<html>old source client</html>');
    }
    const port = await freePort();
    const env = {
      PATH: process.env.PATH, HOME: sandbox, NODE_ENV: 'production',
      HOST: '127.0.0.1', PORT: String(port), SERVER_HOST_TYPE: 'express',
      DB_CLIENT: 'sqlite', DB_FILE: path.join(sandbox, 'trycord.db'),
      TRYCORD_DB_CONFIG_FILE: path.join(sandbox, 'database.json'), TRYCORD_DB_ENV_ONLY: '1',
      JWT_SECRET: randomBytes(32).toString('hex'), JOBS_WORKERS: '1',
      CONTINUUM_FEDERATION_ENABLED: 'off', COMMUNITY_DISCOVERY_ENABLED: 'off',
      PUSH_NOTIFICATIONS_ENABLED: 'off', VOICE_VIDEO_ENABLED: 'off', MAIL_MODE: 'disabled',
      UPLOAD_DIR: path.join(sandbox, 'uploads'), ...extra,
    };
    child = spawn(process.execPath, ['src/' + entry], {cwd: backend,env});
    let logs = '';
    for (const stream of [child.stdout, child.stderr]) {
      stream.setEncoding('utf8').on('data', chunk => { logs = (logs + chunk).slice(-18000); });
    }
    const origin = 'http://127.0.0.1:' + port;
    const get = (route, other={}) => fetch(origin + route, { redirect:'manual', signal:AbortSignal.timeout(2500), ...other, headers:{ Connection:'close', ...other.headers } });
    const deadline = Date.now() + 20000;
    let healthy = false;
    while (Date.now() < deadline && child.exitCode === null) {
      try { if ((await get('/health')).ok) { healthy = true; break; } } catch {}
      await delay(80);
    }
    assert.ok(healthy, 'backend must boot: ' + logs);
    await verify({get, logs, origin});
    console.log('PASS ' + name);
  } finally {
    if (child && child.exitCode === null && child.signalCode === null) {
      const stopped = once(child, 'exit');
      child.kill('SIGTERM');
      const timeout = setTimeout(() => child.kill('SIGKILL'), 5000).unref();
      try { await stopped; } finally { clearTimeout(timeout); }
    }
    await fs.rm(sandbox, {recursive:true,force:true});
  }
}

async function checkMounted({get, origin}, mount='/app', apiOrigin=origin) {
  const alias = await get(mount + '?from=start');
  assert.equal(alias.status,302);
  assert.equal(alias.headers.get('location'),mount + '/?from=start');
  const shell = await get(mount + '/');
  assert.equal(shell.status,200);
  assert.equal(shell.headers.get('cache-control'),'no-store');
  const html = await shell.text();
  assert.match(html,marker);
  assert.ok(html.includes('<base href="' + mount + '/">'));
  const homepage = await get('/');
  assert.equal(homepage.status,200);
  assert.doesNotMatch(await homepage.text(),marker);
  for (const route of ['/login', mount+'/login']) {
    const auth = await get(route + '?next=%2Fsettings');
    assert.equal(auth.status,200,route);
    assert.equal(auth.headers.get('location'),null,route);
    assert.equal(auth.headers.get('referrer-policy'),'no-referrer',route);
    assert.equal(auth.headers.get('x-robots-tag'),'noindex',route);
    const authHtml = await auth.text();
    assert.match(authHtml,marker);
    assert.ok(authHtml.includes('<base href="' + mount + '/">'));
  }
  const old = await get('/login.html?next=%2Fsettings');
  assert.equal(old.status,302);
  assert.equal(old.headers.get('location'),'/login?next=%2Fsettings');
  for (const [pattern,mime] of [
    [/<script\b[^>]+src="(\.\/[^"]+\.js)"/,/javascript/],
    [/<link\b[^>]+href="(\.\/[^"]+\.css)"/,/css/],
    [/<link rel="manifest" href="(\.\/[^"]+)"/,/manifest|json|octet-stream/],
  ]) {
    const resource = html.match(pattern)?.[1];
    assert.ok(resource,'entry must reference a bundled resource matching '+pattern);
    const response = await get(mount + resource.slice(1));
    assert.equal(response.status,200,resource);
    assert.match(response.headers.get('content-type'),mime);
    assert.doesNotMatch(await response.text(),marker,resource);
  }
  const backend = await get(mount + '/backend.json');
  assert.equal((await backend.json()).backendUrl,apiOrigin);
  assert.equal((await (await get('/backend.json')).json()).appUrl,mount);
  assert.equal((await get(mount + '/assets/missing.js')).status,404);
}

async function browserCheck(origin) {
  // Optional: use a local Playwright installation, never a production dependency.
  if (!process.env.QA_PLAYWRIGHT) return;
  const {webkit, chromium, devices} = require(process.env.QA_PLAYWRIGHT);
  const executablePath = process.env.CHROME_BIN;
  const engine = executablePath ? 'Chromium' : 'WebKit';
  const browser = executablePath ? await chromium.launch({executablePath,args:['--no-sandbox']}) : await webkit.launch();
  try {
    const page = await browser.newPage(devices['iPhone 13']);
    const errors = [];
    const resources = new Set();
    page.on('pageerror', err => errors.push(err.message));
    page.on('response', res => { if (res.ok()) resources.add(new URL(res.url()).pathname); });
    await page.goto(origin + '/app');
    assert.ok(new URL(page.url()).pathname.startsWith('/app/'));
    for (const route of ['/app/login','/login']) {
      const loaded = await page.goto(origin + route);
      assert.equal(loaded.status(),200);
      await page.getByRole('heading',{name:'Sign in',exact:true}).waitFor();
      await page.getByRole('button',{name:'Sign in',exact:true}).waitFor();
      assert.equal(await page.locator('base').getAttribute('href'),'/app/');
    }
    assert.ok([...resources].some(resource => /^\/app\/assets\/client-.*\.js$/.test(resource)));
    assert.ok([...resources].some(resource => /^\/app\/assets\/client-.*\.css$/.test(resource)));
    assert.ok(resources.has('/app/backend.json'));
    assert.deepEqual(errors,[]);
    console.log('PASS ' + engine + ' renders real /app/login and root /login using mounted files and same-origin config');
  } finally { await browser.close(); }
}

(async () => {
  const built = await fs.readFile(path.join(root,'frontend/dist/index.html'),'utf8');
  assert.match(built,marker,'Build frontend first with npm --prefix frontend run build');
  await boot('checkout','unified checkout: stock /app, real resources, public and old auth routes',{},async instance=>{
    await checkMounted(instance);
    await browserCheck(instance.origin);
  });
  await boot('packaged','Docker-style layout: prebuilt client is discovered with no options',{},checkMounted);
  await boot('checkout','explicit nested mount stays authoritative',{TRYCORD_APP_MOUNT:'/custom/client/'},async instance=>{
    await checkMounted(instance,'/custom/client');
    assert.equal((await instance.get('/app/login')).status,404);
  });
  await boot('checkout','explicit blank keeps the root client and disables /app',{TRYCORD_APP_MOUNT:''},async ({get})=>{
    const auth = await get('/login');
    assert.equal(auth.status,200);
    assert.match(await auth.text(),/<base href="\/"/);
    assert.equal((await get('/app/login')).status,404);
  });
  await boot('missing','unbuilt checkout: no legacy source shell and no startup build',{},async ({get,logs})=>{
    assert.match(logs,/no built Trycord web client found/);
    for(const route of ['/app','/app/','/app/login']){
      const response=await get(route);
      assert.equal(response.status,404,route);
      assert.doesNotMatch(await response.text(),/old source client|<meta name="trycord-auth"/,route);
    }
    assert.equal((await get('/login')).status,200,'public fallback auth stays reachable');
    assert.equal((await get('/api/health')).status,200);
  });
  await boot('packaged','API-only: health still works; assets and app documents are not served',{TRYCORD_DEPLOYMENT_ROLE:'backend'},async ({get})=>{
    assert.equal((await get('/api/health')).status,200);
    const response=await get('/app/login',{headers:{Accept:'text/html'}});
    assert.equal(response.status,503);
    assert.doesNotMatch(await response.text(),marker);
    assert.equal((await get('/app/backend.json')).status,404);
  });
  const api='https://api.example.test';
  await boot('packaged','split frontend: /app works and config points to named API',{TRYCORD_API_URL:api,TRYCORD_DEPLOYMENT_ROLE:'frontend'},
    instance=>checkMounted(instance,'/app',api),'serve-frontend.js');
})().catch(err => { console.error(err); process.exitCode = 1; });
