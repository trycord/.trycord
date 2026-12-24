'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const mysql = require('mysql2/promise');
const { LATEST_VERSION } = require('../../src/db/migrations');
const backend = path.resolve(__dirname, '../..');

// Explicitly opt in against a newly provisioned, disposable loopback-only
// MySQL instance. The fixed fixture account has rights only to these test DBs.
test('Oracle MySQL boot guard: rejected schema leaves both destinations untouched', async t => {
  const port = Number(process.env.GENESIS_TEST_MYSQL_PORT);
  if (!Number.isInteger(port) || port < 1024 || port > 65535) return t.skip('disposable MySQL fixture not configured');
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'genesis-mysql-guard-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const common = {host:'127.0.0.1', port, user:'genesis_fixture', password:'disposable-only-fixture'};
  const names = ['genesis_newer', 'genesis_failed', 'genesis_ahead_failed', 'genesis_fresh', 'genesis_fallback'];
  async function connect(database) { return mysql.createConnection({...common, database}); }
  async function inspect(database) {
    const db = await connect(database);
    try {
      const [tables] = await db.execute("SELECT TABLE_NAME AS name FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_SCHEMA=DATABASE() ORDER BY TABLE_NAME");
      const [marker] = await db.execute('SELECT value FROM marker');
      const [ledger] = tables.some(row => row.name === 'schema_migrations')
        ? await db.execute('SELECT * FROM schema_migrations ORDER BY version') : [[]];
      return {tables, marker, ledger};
    } finally { await db.end(); }
  }
  for (const [i, database] of names.entries()) {
    const db = await connect(database);
    try {
      const [[count]] = await db.execute('SELECT COUNT(*) AS n FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_SCHEMA=DATABASE()');
      assert.equal(count.n, 0, 'must use freshly provisioned fixture databases');
      await db.query("CREATE TABLE marker (value VARCHAR(50));");
      await db.query("INSERT INTO marker VALUES ('keep me')");
      if (i < 3) {
        await db.query('CREATE TABLE schema_migrations (version INTEGER PRIMARY KEY, name VARCHAR(128) NOT NULL, status VARCHAR(32) NOT NULL, applied_at VARCHAR(64) NOT NULL, duration_ms INTEGER NOT NULL, detail TEXT)');
        const version = i === 1 ? LATEST_VERSION : LATEST_VERSION + 1;
        await db.execute('INSERT INTO schema_migrations VALUES (?,?,?,?,?,?)', [version, 'fixture', i === 0 ? 'applied' : 'failed', new Date().toISOString(), 0, 'test only']);
      }
    } finally { await db.end(); }
  }
  function boot(name) {
    const script = `
      const config = require('./src/db/config');
      const db = require('./src/db');
      config.saveSaved({client:'mysql',host:'127.0.0.1',port:Number(process.env.DB_PORT),name:process.argv[1],user:process.env.DB_USER,password:process.env.DB_PASSWORD});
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
    return spawnSync(process.execPath,['-e',script,name], {
      cwd:backend, encoding:'utf8', timeout:15000,
      env:{PATH:process.env.PATH,HOME:dir,DB_CLIENT:'mysql',DB_HOST:common.host,DB_PORT:String(port),
        DB_NAME:'genesis_fallback',DB_USER:common.user,DB_PASSWORD:common.password,DB_SSL:'false',
        JWT_SECRET:'disposable-test-signing-secret', TRYCOD_DB_CONFIG_FILE:path.join(dir,name+'.json'), TRYCORD_MIGRATION_LOG:'0'},
    });
  }
  const fallbackBefore = await inspect('genesis_fallback');
  for (const [i, name] of names.slice(0,3).entries()) {
    const before = await inspect(name);
    const result = boot(name);
    assert.equal(result.status, 2, result.stdout + result.stderr);
    assert.match(result.stderr, i === 1 ? /failed and has not been resolved/ : /newer than this build/);
    assert.deepEqual(await inspect(name), before);
    assert.deepEqual(await inspect('genesis_fallback'), fallbackBefore);
  }
  const result = boot('genesis_fresh');
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.match(result.stdout, /CONNECTED instance/);
  const fresh = await inspect('genesis_fresh');
  assert.equal(Math.max(...fresh.ledger.map(row => row.version)), LATEST_VERSION);
  assert.deepEqual(fresh.marker, [{value:'keep me'}]);
  assert.deepEqual(await inspect('genesis_fallback'), fallbackBefore);
});
