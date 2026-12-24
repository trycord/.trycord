'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const Database = require('better-sqlite3');
const { LATEST_VERSION } = require('../../src/db/migrations');
const backend = path.resolve(__dirname, '../..');

function makeDatabase(file, ledger) {
  const db = new Database(file);
  db.exec('CREATE TABLE marker (value TEXT); INSERT INTO marker VALUES (\'keep me\')');
  if (ledger) {
    db.exec('CREATE TABLE schema_migrations (version INTEGER PRIMARY KEY, name TEXT NOT NULL, status TEXT NOT NULL, applied_at TEXT NOT NULL, duration_ms INTEGER NOT NULL, detail TEXT)');
    db.prepare('INSERT INTO schema_migrations VALUES (?, ?, ?, ?, ?, ?)').run(ledger.version, 'fixture', ledger.status, new Date().toISOString(), 0, 'test only');
  }
  db.close();
}

function inspect(file) {
  const db = new Database(file, { readonly: true, fileMustExist: true });
  const result = {
    tables: db.prepare("SELECT name, sql FROM sqlite_master WHERE type='table' ORDER BY name").all(),
    marker: db.prepare('SELECT value FROM marker').get(),
  };
  if (result.tables.some(t => t.name === 'schema_migrations')) result.ledger = db.prepare('SELECT * FROM schema_migrations').all();
  db.close();
  return result;
}

async function setup(t, ledger) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'trycord-boot-guard-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const chosen = path.join(dir, 'chosen.db');
  const fallback = path.join(dir, 'fallback.db');
  makeDatabase(chosen, ledger);
  makeDatabase(fallback);
  return { dir, chosen, fallback };
}

function boot(f, chosen = f.chosen) {
  const script = `
    const config = require('./src/db/config');
    const db = require('./src/db');
    config.saveSaved({client:'sqlite',file:process.argv[1]});
    (async () => {
      try {
        await db.connect();
        console.log('CONNECTED', db.status().source);
      } catch (e) {
        console.error('REFUSED', e.message);
        process.exitCode = 2;
      } finally { await db.close(); }
    })();
  `;
  return spawnSync(process.execPath, ['-e', script, chosen], {
    cwd: backend, encoding: 'utf8', timeout: 10000,
    env: { PATH: process.env.PATH, HOME: f.dir, DB_CLIENT: 'sqlite', DB_FILE: f.fallback,
      JWT_SECRET: 'disposable-test-signing-secret', TRYCOD_DB_CONFIG_FILE: path.join(f.dir, 'database.json'),
      TRYCORD_MIGRATION_LOG: '0' },
  });
}

for (const [label, ledger, message] of [
  ['newer applied schema', { version: LATEST_VERSION + 1, status: 'applied' }, /newer than this build/],
  ['failed migration', { version: LATEST_VERSION, status: 'failed' }, /failed and has not been resolved/],
  ['newer failed schema', { version: LATEST_VERSION + 1, status: 'failed' }, /newer than this build/],
]) {
  test('boot rejects ' + label + ' before DDL and never selects a different database', async t => {
    const f = await setup(t, ledger);
    const before = inspect(f.chosen);
    const fallbackBefore = inspect(f.fallback);
    const result = boot(f);
    assert.equal(result.status, 2, result.stdout + result.stderr);
    assert.match(result.stderr, message);
    assert.deepEqual(inspect(f.chosen), before);
    assert.deepEqual(inspect(f.fallback), fallbackBefore);
  });
}

test('a genuinely unreachable saved path still uses the configured fallback', async t => {
  const f = await setup(t, null);
  const result = boot(f, path.join(f.chosen, 'not-a-directory', 'db'));
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.match(result.stdout, /CONNECTED environment/);
  assert.ok(inspect(f.fallback).tables.some(t => t.name === 'schema_migrations'));
});

test('a reachable fresh database is initialized without touching its fallback', async t => {
  const f = await setup(t, null);
  const fallbackBefore = inspect(f.fallback);
  const result = boot(f);
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.match(result.stdout, /CONNECTED instance/);
  assert.equal(Math.max(...inspect(f.chosen).ledger.map(r => r.version)), LATEST_VERSION);
  assert.deepEqual(inspect(f.fallback), fallbackBefore);
});

test('an unreadable ledger fails closed instead of being treated as an unreachable database', async t => {
  const f = await setup(t, null);
  const db = new Database(f.chosen);
  db.exec('CREATE TABLE schema_migrations (broken INTEGER)');
  db.close();
  const before = inspect(f.chosen);
  const fallbackBefore = inspect(f.fallback);
  const result = boot(f);
  assert.equal(result.status, 2, result.stdout + result.stderr);
  assert.match(result.stderr, /schema preparation failed/);
  assert.deepEqual(inspect(f.chosen), before);
  assert.deepEqual(inspect(f.fallback), fallbackBefore);
});
