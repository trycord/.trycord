'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { apiClient, startInstance, registerUser } = require('../helpers/instance');

test('only platform admins may manage allowlisted write-only runtime credentials', async (t) => {
  const instance = await startInstance({
    env: { ADMIN_USERNAMES: 'owner', SMTP_PASSWORD: 'synthetic-mail-lock', TRYCORD_TURN_SECRET: 'synthetic-turn-lock' },
  });
  t.after(() => instance.stop());

  const owner = await registerUser(instance, 'owner');
  const member = await registerUser(instance, 'member');
  const url = '/api/admin/credentials';
  const mailKey = 'mail.deomailApiKey';
  const route = (key) => url + '/' + key;
  const set = (key, value) => owner.put(route(key), { value });
  assert.equal((await apiClient(instance.baseUrl).get(url)).status, 401);
  assert.equal((await member.get(url)).status, 403);
  assert.equal((await owner.get('/api/admin/me')).data.capabilities.serviceCredentials, true);
  assert.equal((await member.put(route(mailKey), { value: 'denied' })).status, 403);
  assert.equal((await owner.post('/api/admin/roles', { userId: member.user.id, role: 'MODERATION_AUDITOR' })).status, 200);
  assert.equal((await member.get(url)).status, 403);
  const initial = await owner.get(url);
  assert.equal(initial.status, 200);
  assert.equal(initial.headers.get('cache-control'), 'no-store');
  assert.equal(initial.data.credentials.length, 9);
  const slots = new Map(initial.data.credentials.map((item) => [item.key, item]));
  assert.equal(slots.get('mail.smtpPassword').source, 'environment');
  assert.equal(slots.get('voice.mesh.stunkey').env, 'TRYCORD_TURN_SECRET');
  assert.equal(slots.get('voice.mesh.stunkey').canWrite, false);
  assert.equal(slots.get('storage.s3SecretKey').restartRequired, true);
  assert.equal((await set('mail.smtpPassword', 'replacement')).status, 403);
  assert.equal((await set('voice.mesh.stunkey', 'replacement')).status, 403);
  assert.equal((await set('JWT_SECRET', 'not-an-allowlisted-setting')).status, 404);
  assert.equal((await set('voice.turnCredential', 'retired')).status, 404);
  assert.equal((await set(mailKey, '     ')).status, 400);
  assert.equal((await set(mailKey, 'abc\n123')).status, 400);
  assert.equal((await set(mailKey, 'x'.repeat(4097))).status, 400);
  assert.equal((await set(mailKey, { invalid: true })).status, 400);

  const first = 'fixture-original-deomail';
  const rotated = 'fixture-replacement-deomail';
  const saved = await set(mailKey, first);
  assert.equal(saved.status, 200, JSON.stringify(saved.data));
  assert.equal(saved.headers.get('cache-control'), 'no-store');
  assert.equal(saved.data.credential.source, 'instance');
  assert.equal(saved.data.credential.set, true);
  assert.equal(saved.data.credential.readable, true);
  assert.equal(saved.data.credential.canClear, true);
  assert.equal((await set(mailKey, rotated)).status, 200);
  const stored = await instance.db.get('SELECT value FROM instance_settings WHERE `key` = ?', [mailKey]);
  assert.ok(stored.value);
  const status = await owner.get(url);
  const audit = await instance.db.all('SELECT * FROM audit_logs');
  assert.ok(audit.some((row) => row.actor_id === owner.user.id && row.target_id === mailKey && row.action === 'rotate_credential'));
  for (const payload of [initial.data, saved.data, status.data, stored, audit]) {
    const serialized = JSON.stringify(payload);
    for (const secret of [first, rotated, 'synthetic-mail-lock', 'synthetic-turn-lock']) {
      assert.ok(!serialized.includes(secret), 'credential must never be exposed');
    }
  }

  assert.equal((await owner.delete(route(mailKey))).status, 400);
  const activate = await owner.put('/api/admin/settings', { __confirm: true, 'mail.mode': 'deomail', 'mail.from': 'verified@example.com' });
  assert.equal(activate.status, 200, JSON.stringify(activate.data));
  const active = (await owner.get(url)).data.credentials.find((item) => item.key === mailKey);
  assert.equal(active.canClear, false);
  assert.equal(active.inUse, true);
  assert.equal((await owner.delete(route(mailKey), { confirm: true })).status, 409);
  assert.equal((await owner.delete('/api/admin/settings/' + mailKey)).status, 409);
  assert.equal((await owner.put('/api/admin/settings', { [mailKey]: null })).status, 400);
  assert.equal((await owner.put('/api/admin/settings', { __confirm: true, 'mail.mode': 'disabled' })).status, 200);
  const removed = await owner.delete(route(mailKey), { confirm: true });
  assert.equal(removed.status, 200, JSON.stringify(removed.data));
  assert.deepEqual([removed.data.credential.source, removed.data.credential.set, removed.data.credential.readable], ['none', false, null]);
  const clearing = await instance.db.get('SELECT actor_id FROM audit_logs WHERE action = ? AND target_id = ?', ['clear_credential', mailKey]);
  assert.equal(clearing.actor_id, owner.user.id);
  assert.equal(await instance.db.get('SELECT value FROM instance_settings WHERE `key` = ?', [mailKey]), undefined);
});
