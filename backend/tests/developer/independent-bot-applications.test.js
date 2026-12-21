'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { startInstance, apiClient, registerUser } = require('../helpers/instance');

test('account-owned app uses one stable install URL and one runtime credential, without a home community', async t => {
  const instance = await startInstance({ jobs: false, client: false, publicSite: false });
  t.after(() => instance.stop());
  const db = instance.db;
  const owner = await registerUser(instance, 'standalone_owner');
  const first = await registerUser(instance, 'standalone_first');
  const second = await registerUser(instance, 'standalone_second');
  const outsider = await registerUser(instance, 'standalone_other');
  const guest = apiClient(instance.baseUrl);
  const management = '/api/bot-applications';
  const dev = '/api/v1';
  assert.equal((await guest.get(dev + '/instance')).data.features.independentBotApplications, true);

  const created = await owner.post(management, { name: 'Independent fixture', description: 'One public link' });
  assert.equal(created.status, 201);
  assert.match(created.data.application.installCode, /^tcba_[A-Za-z0-9_-]{43}$/);
  assert.match(created.data.token, /^trcd_app_/);
  assert.equal(Number((await db.get('SELECT COUNT(*) AS n FROM servers')).n), 0);
  assert.equal(Number((await db.get('SELECT COUNT(*) AS n FROM bot_applications')).n), 0);
  const app = created.data.application;
  assert.equal(app.installEnabled, true);
  assert.deepEqual(app.scopes, ['messages:write']);
  const path = management + '/' + app.id;
  const link = management + '/install/' + app.installCode;
  const runtime = apiClient(instance.baseUrl, created.data.token);
  const listing = await owner.get(management);
  assert.deepEqual(listing.data.applications, [app]);
  assert.equal((await outsider.get(path)).status, 404);
  assert.equal((await outsider.post(path + '/rotate', {})).status, 404);
  assert.equal((await runtime.get(management)).status, 401);
  assert.equal((await guest.get(link)).status, 401);
  assert.equal((await runtime.get(dev + '/applications/self')).data.communityId, null);
  const self = (await runtime.get(dev + '/applications/self')).data.application;
  assert.equal(self.id, app.id);
  assert.equal('installCode' in self, false);
  assert.equal('token' in self, false);

  const make = async (manager, name) => {
    const created = await manager.post('/api/servers', { name });
    assert.equal(created.status, 200);
    return created.data;
  };
  const alpha = await make(first, 'Independent alpha');
  const beta = await make(second, 'Independent beta');
  const unmanaged = await make(outsider, 'Independent other');
  const allowed = await first.get(link);
  assert.equal(allowed.headers.get('cache-control'), 'no-store');
  assert.equal(allowed.headers.get('referrer-policy'), 'no-referrer');
  assert.deepEqual(allowed.data.targets.map(item => item.id), [alpha.serverId]);
  assert.deepEqual(allowed.data.scopes.map(item => item.name), ['messages:write']);
  assert.equal('installCode' in allowed.data.application, false);
  assert.equal((await first.post(link + '/accept', { serverId: unmanaged.serverId, revision: allowed.data.revision })).status, 403);
  const route = s => dev + '/communities/' + s.serverId + '/channels/' + s.channelId + '/messages';
  const notice = { content: 'Fixture runtime notice' };
  assert.equal((await runtime.post(route(alpha), notice)).status, 403);
  const attempts = await Promise.all([0, 1].map(() => first.post(link + '/accept', {
    serverId: alpha.serverId, revision: allowed.data.revision,
  })));
  assert.deepEqual(attempts.map(result => result.status).sort(), [201, 409]);
  const active = attempts.find(result => result.status === 201);
  assert.equal(active.data.installation.applicationId, app.id);
  assert.equal('token' in active.data, false);
  const sameLink = await second.get(link);
  assert.deepEqual(sameLink.data.targets.map(item => item.id), [beta.serverId]);
  const other = await second.post(link + '/accept', { serverId: beta.serverId, revision: sameLink.data.revision });
  assert.equal(other.status, 201);
  assert.equal((await owner.get(path)).data.installations.length, 2);

  const alphaPost = await runtime.post(route(alpha), notice);
  const betaPost = await runtime.post(route(beta), notice);
  assert.equal(alphaPost.status, 201);
  assert.equal(betaPost.status, 201);
  const selected = await db.get('SELECT bot_user_id FROM bot_applications WHERE id=?', [active.data.installation.childApplicationId]);
  assert.equal(alphaPost.data.author_id, selected.bot_user_id);
  assert.notEqual(alphaPost.data.author_id, betaPost.data.author_id);
  const voice = await first.post('/api/servers/' + alpha.serverId + '/channels', { name: 'Voice fixture', type: 'voice' });
  assert.equal(voice.status, 200);
  assert.equal((await runtime.post(route({ ...alpha, channelId: voice.data.id }), notice)).status, 403);
  assert.equal((await runtime.get(route(alpha))).status, 403);
  assert.equal((await runtime.post(dev + '/applications/' + app.id + '/gateway-ticket', {})).status, 403);
  assert.ok([401, 403, 404].includes((await runtime.post('/api/bot/channels/' + alpha.channelId + '/messages', notice)).status));

  await db.run('INSERT INTO channel_permission_overrides (channel_id,permission,effect) VALUES (?,?,?)',
    [alpha.channelId, 'SEND_MESSAGES', 'deny']);
  assert.equal((await runtime.post(route(alpha), notice)).status, 403);
  await db.run('DELETE FROM channel_permission_overrides WHERE channel_id=?', [alpha.channelId]);
  const ts = new Date().toISOString();
  await db.run('INSERT INTO e2ee_group_sessions (id,epoch,created_by,created_at,updated_at) VALUES (?,?,?,?,?)',
    [alpha.channelId, 1, first.user.id, ts, ts]);
  assert.equal((await runtime.post(route(alpha), notice)).data.error.code, 'E2EE_VALIDATION_ERROR');
  await db.run('DELETE FROM e2ee_group_sessions WHERE id=?', [alpha.channelId]);

  assert.equal((await owner.patch(path, { installEnabled: false })).data.application.installEnabled, false);
  assert.equal((await first.get(link)).status, 404);
  assert.equal((await runtime.post(route(alpha), notice)).status, 201, 'turning off installs does not revoke the existing grants');
  const reopened = await owner.patch(path, { installEnabled: true });
  assert.equal(reopened.data.application.installCode, app.installCode);
  assert.equal((await outsider.post(link + '/accept', { serverId: unmanaged.serverId, revision: allowed.data.revision })).status, 409);
  assert.equal((await outsider.get(link)).status, 200);
  const revoke = management + '/installations/' + active.data.installation.id;
  assert.equal((await outsider.del(revoke)).status, 404);
  assert.equal((await first.del(revoke)).status, 200);
  assert.equal((await runtime.post(route(alpha), notice)).status, 403);
  assert.equal((await runtime.post(route(beta), notice)).status, 201);

  const rotated = await owner.post(path + '/rotate', {});
  assert.equal(rotated.status, 200);
  assert.equal(rotated.data.application.installCode, app.installCode);
  assert.equal((await runtime.get(dev + '/applications/self')).status, 401);
  assert.equal((await apiClient(instance.baseUrl, rotated.data.token).post(route(beta), notice)).status, 201);
});
