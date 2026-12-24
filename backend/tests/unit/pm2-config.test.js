'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const root = path.resolve(__dirname, '../../..');

async function relocated(t) {
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'trycord pm2 portable '));
  t.after(() => fs.rm(temp, { recursive: true, force: true }));
  const backend = path.join(temp, 'relocated checkout', 'backend');
  await fs.mkdir(path.join(backend, 'src', 'voice'), { recursive: true });
  await fs.mkdir(path.join(backend, 'src', 'status-monitor'), { recursive: true });
  await fs.copyFile(path.join(root, 'ecosystem.config.js'), path.join(backend, '..', 'ecosystem.config.js'));
  await fs.copyFile(path.join(root, 'backend', 'ecosystem.config.js'), path.join(backend, 'ecosystem.config.js'));
  for (const script of ['src/server.js', 'src/voice/index.js', 'src/status-monitor/index.js']) {
    await fs.writeFile(path.join(backend, script), 'console.log(JSON.stringify({ cwd: process.cwd(), file: __filename }));');
  }
  return { temp, backend };
}

function requireFromOtherDirectory(config, cwd) {
  return JSON.parse(execFileSync(process.execPath, ['-e',
    'console.log(JSON.stringify(require(process.argv[1])));', config],
    { cwd, encoding: 'utf8' }));
}

function assertAppStartsFromCheckout(app, backend) {
  assert.equal(app.cwd, backend, app.name + ' must not depend on invocation cwd or a developer home');
  assert.equal(app.instances, 1);
  assert.equal(app.autorestart, true);
  assert.equal(app.exec_mode, 'fork');
  const resolved = path.resolve(app.cwd, app.script);
  const started = JSON.parse(execFileSync(process.execPath, [resolved], {
    cwd: app.cwd, encoding: 'utf8',
  }));
  assert.equal(started.cwd, backend);
  assert.equal(started.file, resolved);
}

test('root ecosystem launches all three services in its own relocated backend', async t => {
  const { temp, backend } = await relocated(t);
  const apps = requireFromOtherDirectory(path.join(backend, '..', 'ecosystem.config.js'), temp).apps;
  assert.deepEqual(apps.map(a => a.name), ['trycord-api', 'trycord-voice', 'trycord-status-monitor']);
  for (const app of apps) assertAppStartsFromCheckout(app, backend);
});

test('API-only ecosystem resolves the same checkout instead of a hard-coded older clone', async t => {
  const { temp, backend } = await relocated(t);
  const apps = requireFromOtherDirectory(path.join(backend, 'ecosystem.config.js'), temp).apps;
  assert.deepEqual(apps.map(a => a.name), ['trycord-api']);
  assertAppStartsFromCheckout(apps[0], backend);
  assert.equal(apps[0].max_memory_restart, '1G', 'legacy deployment keeps its existing memory policy');
});

test('installed PM2 resolves relocated ecosystem scripts without starting a daemon', async t => {
  const common = process.env.TEST_PM2_COMMON;
  if (!common) return t.skip('optional installed PM2 parser');
  const { temp, backend } = await relocated(t);
  for (const config of [path.join(backend, '..', 'ecosystem.config.js'), path.join(backend, 'ecosystem.config.js')]) {
    const childScript = `
      const assert = require('node:assert/strict');
      const path = require('node:path');
      const [common, config, backend] = process.argv.slice(1);
      const pm2 = require(common);
      const entries = require(config).apps;
      for (const app of entries) {
        const expected = path.resolve(backend, app.script);
        const prepared = pm2.prepareAppConf({cwd: process.cwd()}, app);
        if (prepared instanceof Error) throw prepared;
        assert.equal(prepared.pm_exec_path, expected);
        assert.equal(prepared.pm_cwd, backend);
        assert.equal(prepared.exec_mode, 'fork_mode');
      }
      console.log(entries.length);
    `;
    const count = execFileSync(process.execPath, ['-e', childScript, common, config, backend], {
      cwd: temp, encoding: 'utf8', env: { PATH: process.env.PATH, HOME: temp, PM2_HOME: path.join(temp, 'pm2') },
    });
    assert.match(count, /^(1|3)\s*$/);
  }
  await assert.rejects(fs.stat(path.join(temp, 'pm2', 'pm2.pid')), { code: 'ENOENT' });
});
