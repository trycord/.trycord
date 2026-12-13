'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { startInstance, registerUser } = require('../helpers/instance');

test('curated profile tags are optional, owned, bounded, and follow global profile visibility', async (t) => {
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
  assert.deepEqual((await member.get('/api/users/me')).data.profileTags, []);
  const saved = await member.patch('/api/users/me', { profileTags: ids });
  assert.equal(saved.status, 200);
  assert.deepEqual(saved.data.profileTags, ids);
  assert.deepEqual(saved.data.profileBadges, ids, 'older clients still see the tag alias');
  assert.deepEqual((await owner.get(global)).data.profileTags, ids);
  assert.deepEqual((await owner.get(card)).data.global.profileTags, ids);
  assert.equal((await outsider.get(card)).status, 403);

  for (const invalid of ['music', null, ['staff'], ['verified'], ['admin'], ['<img>'], ['music', 'music'], ['builder', 'artist', 'music', 'gaming'], [8]]) {
    assert.equal((await member.patch('/api/users/me', { profileTags: invalid })).status, 400);
  }
  assert.deepEqual((await member.get('/api/users/me')).data.profileTags, ids);
  assert.deepEqual((await member.get('/api/me/export')).data.data.account.profile_badges, ids);
  assert.deepEqual((await owner.get('/api/me/export')).data.data.account.profile_badges, []);
  assert.equal((await member.patch('/api/me/privacy', { profileVisibility: 'nobody' })).status, 200);
  assert.notEqual((await owner.get(global)).status, 200);
  assert.equal((await owner.get(card)).data.global, null);
  assert.deepEqual((await member.get(card)).data.global.profileTags, ids);
  assert.equal((await member.post('/api/me/blocks', { userId: owner.user.id })).status, 200);
  assert.equal((await owner.get(card)).status, 404);

  assert.equal((await member.patch('/api/users/me', { profileTags: [] })).status, 200);
  assert.deepEqual((await member.get('/api/users/me')).data.profileTags, []);
  assert.deepEqual((await member.get('/api/me/export')).data.data.account.profile_badges, []);
});

test('account anniversary badges come only from the server and follow profile audience', async (t) => {
  const instance = await startInstance();
  t.after(() => instance.stop());
  const owner = await registerUser(instance, 'earned_room_owner');
  const veteran = await registerUser(instance, 'earned_veteran');
  const newcomer = await registerUser(instance, 'earned_newcomer');
  const community = (await owner.post('/api/servers', { name: 'Milestone room' })).data;
  assert.equal((await veteran.post('/api/servers/join/' + community.joinCode, {})).status, 200);
  const card = '/api/servers/' + community.serverId + '/members/' + veteran.user.id + '/profile';
  const global = '/api/users/' + veteran.user.id;

  assert.deepEqual((await newcomer.get('/api/users/me')).data.earnedBadges, []);
  const spoof = await newcomer.patch('/api/users/me', { profileTags: ['builder'], earnedBadges: ['one-year'] });
  assert.equal(spoof.status, 400);
  assert.deepEqual((await newcomer.get('/api/users/me')).data.profileTags, []);
  assert.equal((await newcomer.patch('/api/users/me', { profileTags: ['one-year'] })).status, 400);
  assert.equal((await newcomer.patch('/api/users/me', { profileBadges: ['one-year'] })).status, 400);
  assert.equal((await newcomer.patch('/api/users/me', { profileBadges: ['music'], createdAt: '2020-01-01T00:00:00.000Z' })).status, 200);
  assert.deepEqual((await newcomer.get('/api/users/me')).data.earnedBadges, []);

  // This is a throwaway SQLite database: represent an actual older account by
  // changing only its qualifying account date, not by inserting award rows.
  await instance.db.run('UPDATE users SET created_at = ? WHERE id = ?', ['2020-01-01T00:00:00.000Z', veteran.user.id]);
  assert.deepEqual((await veteran.get('/api/users/me')).data.earnedBadges, ['one-year']);
  assert.deepEqual((await owner.get(global)).data.earnedBadges, ['one-year']);
  assert.deepEqual((await owner.get(card)).data.global.earnedBadges, ['one-year']);
  assert.equal((await veteran.patch('/api/users/me', { profileTags: ['music'] })).status, 200);
  assert.deepEqual((await veteran.get('/api/users/me')).data.earnedBadges, ['one-year']);

  assert.equal((await veteran.patch('/api/me/privacy', { profileVisibility: 'nobody' })).status, 200);
  assert.notEqual((await owner.get(global)).status, 200);
  assert.equal((await owner.get(card)).data.global, null);
  assert.deepEqual((await veteran.get(card)).data.global.earnedBadges, ['one-year']);
});

test('one-year badge starts at the UTC calendar anniversary and never applies to bots or erased identities', () => {
  const { earnedProfileBadges } = require('../../src/services/earnedProfileBadges');
  const account = { username: 'member', created_at: '2024-06-02T10:00:00Z' };
  assert.deepEqual(earnedProfileBadges(account, Date.parse('2025-06-02T09:59:59Z')), []);
  assert.deepEqual(earnedProfileBadges(account, Date.parse('2025-06-02T10:00:00Z')), ['one-year']);
  assert.deepEqual(earnedProfileBadges({ ...account, is_bot: 1 }), []);
  assert.deepEqual(earnedProfileBadges({ ...account, username: 'deleted-515cf7d5-63cd-40a5-a67a-6acdb7b2fc6e' }), []);
  assert.deepEqual(earnedProfileBadges({ ...account, created_at: 'not a date' }), []);
});

test('migration 13 adds optional interest-tag storage without rewriting an existing account', async () => {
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
