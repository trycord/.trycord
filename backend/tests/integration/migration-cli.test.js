'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { join, resolve } = require('node:path');
const { spawnSync } = require('node:child_process');
const Database = require('better-sqlite3');
const migrations = require('../../src/db/migrations');
const { applySchema } = require('../../src/db/schema');
const { connect } = require('../../src/db/sqlite');
const backend = resolve(__dirname, '../..');

function cli(file, args, script='migrate.js') {
  return spawnSync(process.execPath, [join(backend, 'scripts', script), ...args], {
    cwd: backend, encoding: 'utf8', env: { ...process.env, TRYCOD_DB_ENV_ONLY:'1', DB_CLIENT:'sqlite', DB_FILE:file },
  });
}

test('migration status is truly read-only and refuses a nonexistent SQLite file', async t => {
  const dir = await fs.mkdtemp(join(tmpdir(), 'trycord-cli-status-'));
  t.after(() => fs.rm(dir, { recursive:true, force:true }));
  const dbFile = join(dir, 'existing.db');
  const raw = new Database(dbFile);
  raw.exec('CREATE TABLE marker (value TEXT); INSERT INTO marker VALUES (\'untouched\')');
  raw.close();
  const prior = await fs.readFile(dbFile);
  const out = cli(dbFile, ['--status']);
  assert.equal(out.status, 0, out.stderr);
  assert.match(out.stdout, /applied:\s+none/);
  assert.deepEqual(await fs.readFile(dbFile), prior);
  const missing = join(dir, 'missing.db');
  assert.notEqual(cli(missing, ['--status']).status, 0);
  await assert.rejects(fs.stat(missing), {code:'ENOENT'});
});

test('migration status does not apply schema 21, failed ledger blocks writes and explicit retry works', async t => {
  const dir = await fs.mkdtemp(join(tmpdir(), 'trycord-cli-retry-'));
  t.after(() => fs.rm(dir, { recursive:true, force:true }));
  const file = join(dir, 'fixture.db');
  const db = await connect(file);
  await applySchema(db);
  await migrations.run(db, { target: 20 });
  await db.exec('DROP TABLE IF EXISTS independent_bot_commands');
  await db.exec("CREATE TABLE fixture_marker (value TEXT); INSERT INTO fixture_marker VALUES ('preserved')");
  await db.close();
  const status = cli(file, ['--status']);
  assert.equal(status.status, 0, status.stderr);
  assert.match(status.stdout, /pending:\s+21(?:,|\s|$)/);
  let raw = new Database(file);
  assert.equal(raw.prepare('SELECT MAX(version) AS n FROM schema_migrations').get().n,20);
  assert.equal(raw.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE name='independent_bot_commands'").get().n,0);
  raw.prepare('INSERT INTO schema_migrations (version,name,status,applied_at,duration_ms,detail) VALUES (21,?,?,?,?,?)')
    .run('Account-owned bot slash commands','failed',new Date().toISOString(),0,'disposable test');
  raw.close();
  const failure = cli(file, []);
  assert.notEqual(failure.status, 0);
  raw = new Database(file);
  assert.equal(raw.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE name='independent_bot_commands'").get().n,0);
  raw.close();
  const retry = cli(file, ['--retry']);
  assert.equal(retry.status, 0, retry.stderr);
  raw = new Database(file);
  assert.equal(raw.prepare('SELECT status FROM schema_migrations WHERE version=21').get().status,'applied');
  assert.equal(raw.prepare('SELECT value FROM fixture_marker').get().value,'preserved');
  raw.close();
});

test('staged MySQL command refuses unsupported release and wrong database engine before connecting', async t => {
  const dir = await fs.mkdtemp(join(tmpdir(), 'trycord-cli-guard-'));
  t.after(() => fs.rm(dir, { recursive:true, force:true }));
  const file = join(dir, 'never-create.db');
  const unsupported = cli(file, ['--database','fixture','--to','24'], 'migrate-mysql-21-24.js');
  if (migrations.LATEST_VERSION === 21) {
    assert.notEqual(unsupported.status,0);
    assert.match(unsupported.stderr,/matching Trycord release/);
  }
  const wrongEngine = cli(file, ['--database','fixture'], 'migrate-mysql-21-24.js');
  assert.notEqual(wrongEngine.status,0);
  assert.match(wrongEngine.stderr,/not the requested MySQL database/);
  await assert.rejects(fs.stat(file),{code:'ENOENT'});
});
