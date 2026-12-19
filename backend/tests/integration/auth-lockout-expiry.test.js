'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {startInstance,apiClient,registerUser} = require('../helpers/instance');

test('login and reconfirmation preserve active locks and reset exactly on expiry', async (t) => {
  const instance = await startInstance({jobs:false,client:false,publicSite:false});
  t.after(() => instance.stop());
  const api = apiClient(instance.baseUrl);
  const username = 'fixture_expiry';
  const password = 'correct-horse-battery';
  await registerUser(instance,username,password);
  const db = instance.db;
  const {id} = await db.get('SELECT id FROM users WHERE username = ?', [username]);
  const guard = require('../../src/services/twofactor');
  const get = () => db.get('SELECT login_fail_count, login_locked_until, confirm_fail_count, confirm_locked_until FROM users WHERE id = ?', [id]);
  const seed = (count,until) => db.run('UPDATE users SET login_fail_count = ?, login_locked_until = ?, confirm_fail_count = ?, confirm_locked_until = ? WHERE id = ?', [count,until,count,until,id]);

  await t.test('an active login lock preserves its existing expiry and refuses new sessions', async () => {
    const until = new Date(Date.now()+75_000).toISOString();
    await seed(guard.MAX_FAILURES,until);
    const denied=await api.post('/api/auth/login',{username,password});
    assert.equal(denied.status,429);
    assert.equal(denied.data?.error?.code,'ACCOUNT_LOCKED');
    assert.equal(denied.data?.token,undefined);
    assert.equal((await get()).login_locked_until,until);
    assert.equal(await guard.recordConfirmFailure(id),true);
    assert.equal((await get()).confirm_locked_until,until);
  });

  await t.test('the first failed sign-in after the waiting period is refused and counted normally', async () => {
    await seed(guard.MAX_FAILURES,new Date(Date.now()-1000).toISOString());
    const denied=await api.post('/api/auth/login',{username,password:'invalid-test-password'});
    assert.equal(denied.status,401);
    assert.equal(denied.data?.token,undefined);
    assert.equal((await get()).login_fail_count,1);
    assert.equal((await get()).login_locked_until,null);
    assert.equal(await guard.recordConfirmFailure(id),false);
    assert.equal((await get()).confirm_fail_count,1);
    assert.equal((await get()).confirm_locked_until,null);
    assert.equal((await api.post('/api/auth/login',{username,password})).status,200);
  });

  await t.test('a full new failure window still enforces the same policy', async () => {
    await seed(guard.MAX_FAILURES-1,null);
    const denied=await api.post('/api/auth/login',{username,password:'invalid-test-password'});
    assert.equal(denied.status,429);
    assert.equal(denied.data?.token,undefined);
    const row=await get();
    assert.equal(row.login_fail_count,guard.MAX_FAILURES);
    assert.ok(Date.parse(row.login_locked_until)>Date.now());
  });
});
