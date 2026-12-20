'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { startInstance, registerUser } = require('../helpers/instance');

test('DM retries only confirmed deadlocks, keeping one row per nonce', async (t) => {
  const instance = await startInstance({ client: false, publicSite: false });
  t.after(() => instance.stop());
  const alice = await registerUser(instance, 'dm_alice');
  const bob = await registerUser(instance, 'dm_bob');
  const opened = await alice.post('/api/dms', { userId: bob.user.id });
  assert.equal(opened.ok, true);
  const conversationId = opened.data.id;

  const original = instance.db.transaction.bind(instance.db);
  const deadlock = () => Object.assign(new Error('simulated MySQL deadlock'), { code: 'ER_LOCK_DEADLOCK', errno: 1213 });
  let mode = 'once', attempts = 0;
  t.mock.method(instance.db, 'transaction', async callback => {
    attempts++;
    if (mode === 'unknown') throw Object.assign(new Error('lost connection'), { code: 'PROTOCOL_CONNECTION_LOST' });
    // Real rollback in the disposable SQLite fixture. The injected MySQL
    // driver error is thrown after the callback wrote the row, before commit.
    return original(async transaction => {
      let locked = false;
      const result = await callback({
        ...transaction,
        dialect: 'mysql',
        async get(sql, params) {
          if (sql.endsWith('FOR UPDATE')) {
            assert.equal(locked, false);
            locked = true;
            return transaction.get(sql.replace(/ FOR UPDATE$/, ''), params);
          }
          assert.ok(locked, 'the parent must be locked before reading the next sequence');
          return transaction.get(sql, params);
        },
        async run(sql, params) {
          assert.ok(locked, 'the parent must be locked before any writes');
          return transaction.run(sql, params);
        },
      });
      if (mode === 'persistent' || (mode === 'once' && attempts === 1)) throw deadlock();
      return result;
    });
  });
  const dms = require('../../src/services/dms/send');
  const send = (nonce) => dms.send(alice.user.id, 'dm_alice', conversationId,
    { content: 'fixture message', clientNonce: nonce });

  const message = await send('fixture-retry');
  assert.equal(attempts, 2);
  assert.equal((await send('fixture-retry')).id, message.id);
  assert.equal(attempts, 2, 'a repeated request is resolved from the committed row');

  mode = 'persistent';
  attempts = 0;
  await assert.rejects(() => send('fixture-uncommitted'), { code: 'ER_LOCK_DEADLOCK' });
  assert.equal(attempts, 5);
  mode = 'unknown';
  attempts = 0;
  await assert.rejects(() => send('fixture-unknown'), { code: 'PROTOCOL_CONNECTION_LOST' });
  assert.equal(attempts, 1, 'a transport error may have an unknown commit outcome');
  const rows = await instance.db.all('SELECT id, client_nonce FROM dm_messages WHERE conversation_id = ?', [conversationId]);
  assert.deepEqual(rows, [{ id: message.id, client_nonce: 'fixture-retry' }]);
});
