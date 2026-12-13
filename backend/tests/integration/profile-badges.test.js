'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { startInstance, registerUser } = require('../helpers/instance');

test('curated profile badges are optional, owned, bounded, and follow global profile visibility', async (t) => {
  const instance = await startInstance();
  t.after(() => instance.stop());
  const owner = await registerUser(instance, 'badges_room_owner');
  const member = await registerUser(instance, 'badges_member');
  const outsider = await registerUser(instance, 'badges_outsider');
  const community = (await owner.post('/api/servers', { name: 'Badge room' })).data;
  assert.equal((await member.post('/api/servers/join/' + community.joinCode, {})).status, 200);
  const card = '/api/servers/' + community.serverId + '/members/' + member.user.id + '/profile';
  const global = '/api/users/' + member.user.id;
  const ids = ['builder', 'music', 'gaming'];
  assert.deepEqual((await member.get('/api/users/me')).data.profileBadges, []);
  const saved = await member.patch('/api/users/me', { profileBadges: ids });
  assert.equal(saved.status, 200);
  assert.deepEqual(saved.data.profileBadges, ids);
  assert.deepEqual((await owner.get(global)).data.profileBadges, ids);
  assert.deepEqual((await owner.get(card)).data.global.profileBadges, ids);
  assert.equal((await outsider.get(card)).status, 403);

  for (const invalid of ['music', null, ['staff'], ['verified'], ['admin'], ['<img>'], ['music', 'music'], ['builder', 'artist', 'music', 'gaming'], [8]]) {
    assert.equal((await member.patch('/api/users/me', { profileBadges: invalid })).status, 400);
  }
  assert.deepEqual((await member.get('/api/users/me')).data.profileBadges, ids);
  assert.deepEqual((await member.get('/api/me/export')).data.data.account.profile_badges, ids);
  assert.deepEqual((await owner.get('/api/me/export')).data.data.account.profile_badges, []);
  assert.equal((await member.patch('/api/me/privacy', { profileVisibility: 'nobody' })).status, 200);
  assert.notEqual((await owner.get(global)).status, 200);
  assert.equal((await owner.get(card)).data.global, null);
  assert.deepEqual((await member.get(card)).data.global.profileBadges, ids);
  assert.equal((await member.post('/api/me/blocks', { userId: owner.user.id })).status, 200);
  assert.equal((await owner.get(card)).status, 404);

  assert.equal((await member.patch('/api/users/me', { profileBadges: [] })).status, 200);
  assert.deepEqual((await member.get('/api/users/me')).data.profileBadges, []);
  assert.deepEqual((await member.get('/api/me/export')).data.data.account.profile_badges, []);
});

test('migration 13 adds optional badge storage without rewriting an existing account', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tc-badges-migration-'));
  const conn = await require('../../src/db/sqlite').connect(path.join(dir, 'db.sqlite'));
  try {
    await require('../../src/db/schema').applySchema(conn);
    await conn.exec('ALTER TABLE users DROP COLUMN profile_badges');
    await conn.run('INSERT INTO users (id, username, password_hash, created_at) VALUES (?, ?, ?, ?)',
      ['owner', 'migration_owner', 'test-only', new Date().toISOString()]);
    const migration = require('../../src/db/migrations').MIGRATIONS.find(row => row.version === 13);
    await migration.up(conn);
    await migration.up(conn);
    await migration.verify(conn);
    const row = await conn.get('SELECT username, profile_badges FROM users WHERE id = ?', ['owner']);
    assert.equal(row.username, 'migration_owner');
    assert.equal(row.profile_badges, null);
  } finally { await conn.close(); fs.rmSync(dir, { recursive: true, force: true }); }
});
