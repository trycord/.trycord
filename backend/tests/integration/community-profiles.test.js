'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { startInstance, registerUser } = require('../helpers/instance');

test('community profiles keep authored text and visibility tied to membership', async (t) => {
  const instance = await startInstance();
  t.after(() => instance.stop());

  const owner = await registerUser(instance, 'profile_owner');
  const member = await registerUser(instance, 'profile_member');
  const outsider = await registerUser(instance, 'profile_outsider');
  const create = async name => (await owner.post('/api/servers', { name })).data;
  const first = await create('First room');
  const second = await create('Second room');
  for (const community of [first, second]) {
    const joined = await member.post('/api/servers/join/' + community.joinCode, {});
    assert.equal(joined.status, 200);
  }
  const route = id => '/api/servers/' + id + '/members/' + member.user.id + '/profile';
  const global = '/api/users/' + member.user.id;
  const special = 'Saxo engineer\n<strong>Plain text</strong>';

  const saved = await member.put(route(first.serverId), { nickname: 'First nickname', bio: special });
  assert.equal(saved.status, 200, JSON.stringify(saved.data));
  assert.equal(saved.data.bio, special);
  assert.match(saved.headers.get('cache-control'), /no-store/);
  assert.equal((await owner.get(route(first.serverId))).data.nickname, 'First nickname');
  assert.equal((await owner.get(route(second.serverId))).data.bio, null);
  assert.equal((await owner.get(global)).data.bio, null);
  assert.equal((await outsider.get(route(first.serverId))).status, 403);
  assert.equal((await owner.put(route(first.serverId), { nickname: null, bio: 'wrong' })).status, 403);
  assert.equal((await member.put(route(first.serverId), { nickname: 'x', bio: 'allowed' })).status, 400);
  assert.equal((await member.put(route(first.serverId), { nickname: null, bio: {} })).status, 400);
  assert.equal((await member.put(route(first.serverId), { nickname: null, bio: 'a'.repeat(201) })).status, 400);
  assert.equal((await member.put(route(first.serverId), { bio: null })).status, 400);

  await member.patch('/api/users/me', { displayName: 'Private global name', bio: 'Private global bio' });
  assert.equal((await owner.get(route(first.serverId))).data.global.bio, 'Private global bio');
  await member.patch('/api/me/privacy', { profileVisibility: 'nobody' });
  const deniedFallback = (await owner.get(route(first.serverId))).data;
  assert.equal(deniedFallback.global, null);
  assert.equal(deniedFallback.bio, special, 'explicitly authored community bio remains scoped');
  assert.ok(!JSON.stringify(deniedFallback).includes('Private global'));
  const accountExport = await member.get('/api/me/export');
  assert.equal(accountExport.status, 200);
  assert.equal(accountExport.data.data.communities.find(row => row.server_id === first.serverId).community_bio, special);
  await member.post('/api/me/blocks', { userId: owner.user.id });
  assert.equal((await owner.get(route(first.serverId))).status, 404);
  assert.equal((await member.get(route(first.serverId))).status, 200);

  const cleared = await member.put(route(first.serverId), { nickname: null, bio: null });
  assert.equal(cleared.status, 200);
  assert.equal(cleared.data.nickname, null);
  assert.equal(cleared.data.bio, null);
});

test('migration 10 upgrades an existing membership without losing its nickname', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tc-community-profile-'));
  const conn = await require('../../src/db/sqlite').connect(path.join(dir, 'db.sqlite'));
  try {
    await require('../../src/db/schema').applySchema(conn);
    await conn.exec('ALTER TABLE server_members DROP COLUMN community_bio');
    const now = new Date().toISOString();
    await conn.run('INSERT INTO users (id, username, password_hash, created_at) VALUES (?, ?, ?, ?)',
      ['owner', 'migration_owner', 'test-only', now]);
    await conn.run('INSERT INTO servers (id, name, owner_id, join_code, created_at) VALUES (?, ?, ?, ?, ?)',
      ['community', 'Old community', 'owner', 'invite-code', now]);
    await conn.run('INSERT INTO server_members (id, user_id, server_id, nickname, joined_at) VALUES (?, ?, ?, ?, ?)',
      ['membership', 'owner', 'community', 'Original nickname', now]);

    const migration = require('../../src/db/migrations').MIGRATIONS.find(row => row.version === 10);
    await migration.up(conn);
    await migration.up(conn);
    await migration.verify(conn);
    const row = await conn.get('SELECT nickname, community_bio FROM server_members WHERE id = ?', ['membership']);
    assert.equal(row.nickname, 'Original nickname');
    assert.equal(row.community_bio, null);
  } finally { await conn.close(); fs.rmSync(dir, { recursive: true, force: true }); }
});
