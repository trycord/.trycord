'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { connect } = require('../../src/db/sqlite');

function deferred() {
  let resolve;
  const promise = new Promise(r => { resolve = r; });
  return { promise, resolve };
}
async function fixture(t) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'trycord-transaction-'));
  const db = await connect(path.join(dir, 'test.sqlite'));
  t.after(async () => { await db.close(); await fs.rm(dir, { recursive: true, force: true }); });
  await db.exec('CREATE TABLE entries (id INTEGER PRIMARY KEY, label TEXT NOT NULL)');
  return db;
}

test('an unrelated write and read cannot join or observe a transaction that rolls back', async t => {
  const db = await fixture(t);
  const entered = deferred();
  const release = deferred();
  const failed = assert.rejects(db.transaction(async tx => {
    await tx.run('INSERT INTO entries VALUES (1, ?)', ['private']);
    entered.resolve();
    await release.promise;
    throw new Error('injected failure');
  }), /injected failure/);
  await entered.promise;
  const write = db.run('INSERT INTO entries VALUES (2, ?)', ['independent']);
  const read = db.all('SELECT label FROM entries ORDER BY id');
  release.resolve();
  await failed;
  await write;
  assert.deepEqual(await read, [{ label: 'independent' }]);
  assert.deepEqual(await db.all('SELECT label FROM entries ORDER BY id'), [{ label: 'independent' }]);
});

test('transaction-owned global queries remain usable and other work waits for commit', async t => {
  const db = await fixture(t);
  const entered = deferred(); const release = deferred();
  let escaped;
  const transaction = db.transaction(async tx => {
    escaped = tx;
    await tx.run('INSERT INTO entries VALUES (1, ?)', ['committed']);
    assert.deepEqual(await db.get('SELECT label FROM entries WHERE id=1'), { label: 'committed' });
    entered.resolve();
    await release.promise;
    await db.run('INSERT INTO entries VALUES (2, ?)', ['inside']);
  });
  await entered.promise;
  let settled = false;
  const read = db.all('SELECT label FROM entries ORDER BY id').then(rows => { settled = true; return rows; });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(settled, false);
  release.resolve();
  await transaction;
  assert.deepEqual(await read, [{ label: 'committed' }, { label: 'inside' }]);
  await assert.rejects(escaped.get('SELECT 1'), /no longer active/);
});

test('nested transaction and invalid SQL reject without poisoning the queue', async t => {
  const db = await fixture(t);
  await assert.rejects(db.transaction(async () => db.transaction(async () => {})), /Nested SQLite transactions/);
  await assert.rejects(db.run('INSERT INTO missing VALUES (1)'));
  await db.transaction(tx => tx.run('INSERT INTO entries VALUES (1, ?)', ['recovered']));
  assert.deepEqual(await db.get('SELECT label FROM entries WHERE id=1'), { label: 'recovered' });
});
