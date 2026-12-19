'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const Database = require('better-sqlite3');
const { makeVerifiedCopy, verify } = require('../../scripts/sqlite-recovery');

test('back up committed WAL data, verify and recover to a separate file without overwriting', async t => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'trycord-recovery-test-'));
  const source = path.join(dir, 'live.sqlite');
  const snapshot = path.join(dir, 'snapshot.sqlite');
  const recovered = path.join(dir, 'recovered.sqlite');
  const writer = new Database(source);
  t.after(async () => { if (writer.open) writer.close(); await fs.rm(dir, { recursive: true, force: true }); });
  writer.pragma('journal_mode = WAL');
  writer.pragma('wal_autocheckpoint = 0');
  writer.exec("CREATE TABLE messages (id INTEGER PRIMARY KEY, body TEXT); INSERT INTO messages VALUES (1, 'saved');");
  assert.ok((await fs.stat(source + '-wal')).size > 0);
  assert.equal((await makeVerifiedCopy(source, snapshot)).integrity, 'ok');
  assert.equal((await fs.stat(snapshot)).mode & 0o777, 0o600);
  writer.exec("INSERT INTO messages VALUES (2, 'after snapshot');");
  assert.deepEqual(verify(snapshot), { integrity: 'ok', tableCount: 1 });
  await makeVerifiedCopy(snapshot, recovered);
  const reader = new Database(recovered, { readonly: true, fileMustExist: true });
  try { assert.deepEqual(reader.prepare('SELECT * FROM messages').all(), [{ id: 1, body: 'saved' }]); }
  finally { reader.close(); }
  for (const dest of [source, snapshot, recovered]) {
    await assert.rejects(makeVerifiedCopy(source, dest), { code: 'EEXIST' });
  }
  assert.equal(writer.prepare('SELECT count(*) n FROM messages').get().n, 2);
  assert.ok(!(await fs.readdir(dir)).some(name => name.startsWith('.trycord-recovery-')));
});

test('missing or invalid sources do not publish a file', async t => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'trycord-recovery-test-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const target = path.join(dir, 'out.sqlite');
  await assert.rejects(makeVerifiedCopy(path.join(dir, 'missing'), target), { code: 'ENOENT' });
  const bad = path.join(dir, 'bad.sqlite');
  await fs.writeFile(bad, 'not a database');
  await assert.rejects(makeVerifiedCopy(bad, target));
  await assert.rejects(fs.stat(target), { code: 'ENOENT' });
  assert.deepEqual(await fs.readdir(dir), ['bad.sqlite']);
});

test('strict verification rejects unrelated SQLite and a failed or incomplete Trycord ledger', async t => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'trycord-verify-schema-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const dbPath = path.join(dir, 'fixture.sqlite');
  const writer = new Database(dbPath);
  try {
    writer.exec('CREATE TABLE unrelated (id INTEGER)');
    assert.throws(() => verify(dbPath, { expectedSchema: 1 }), /missing required Trycord tables/);
    writer.exec("CREATE TABLE users (id INTEGER); CREATE TABLE channels (id INTEGER); CREATE TABLE messages (id INTEGER); CREATE TABLE schema_migrations (version INTEGER PRIMARY KEY, status TEXT); INSERT INTO schema_migrations VALUES (1, 'applied'), (3, 'applied');");
    assert.throws(() => verify(dbPath, { expectedSchema: 3 }), /does not match/);
    writer.exec("INSERT INTO schema_migrations VALUES (2, 'failed')");
    assert.throws(() => verify(dbPath, { expectedSchema: 3 }), /does not match/);
    writer.exec("UPDATE schema_migrations SET status = 'applied' WHERE version = 2");
    assert.equal(verify(dbPath, { expectedSchema: 3 }).schemaVersion, 3);
  } finally { writer.close(); }
});
