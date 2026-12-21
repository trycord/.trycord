'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { startInstance, apiClient, registerUser } = require('../helpers/instance');

test('one application token posts as each approved installation, without granting other capabilities', async t => {
  const instance = await startInstance({ jobs: false, client: false, publicSite: false });
  t.after(() => instance.stop());
  const owner = await registerUser(instance, 'runtime_owner');
  const manager = await registerUser(instance, 'runtime_manager');
  const db = instance.db;
  async function make(actor, name) {
    const created = await actor.post('/api/servers', { name });
    assert.equal(created.status, 200);
    return created.data;
  }
  const home = await make(owner, 'Runtime home');
  const alpha = await make(manager, 'Runtime alpha');
  const beta = await make(manager, 'Runtime beta');
  const notes = await make(manager, 'Runtime notes');
  const unpublished = await make(manager, 'Runtime not installed');
  const dev = '/api/v1';
  const apps = dev + '/communities/' + home.serverId + '/applications';
  const application = await owner.post(apps, { name: 'Runtime fixture', scopes: ['messages:read', 'messages:write'] });
  assert.equal(application.status, 201);
  const appId = application.data.application.id;
  const installs = '/api/bot-installs';
  const manage = installs + '/applications/' + appId;
  async function grant(community, scopes, bound = false) {
    const link = await owner.post(manage + '/invites', { scopes, expiresInHours: 24, ...(bound ? { targetServerId: community.serverId } : {}) });
    assert.equal(link.status, 201);
    const path = installs + '/' + link.data.code;
    const review = await manager.get(path);
    assert.equal(review.status, 200);
    if (bound) {
      assert.match(link.data.code, /^tcbi_/);
      assert.deepEqual(review.data.targets.map(item => item.id), [community.serverId]);
      const wrong = await manager.post(path + '/accept', { serverId: unpublished.serverId, revision: review.data.revision });
      assert.equal(wrong.status, 403);
    }
    const accept = await manager.post(path + '/accept', { serverId: community.serverId, revision: review.data.revision });
    assert.equal(accept.status, 201);
    assert.equal('token' in accept.data, false);
    return accept.data.installation;
  }
  const first = await grant(alpha, ['messages:write', 'messages:read']);
  const second = await grant(beta, ['messages:write'], true);
  await grant(notes, ['messages:read']);

  const channel = srv => dev + '/communities/' + srv.serverId + '/channels/' + srv.channelId + '/messages';
  const body = { content: 'Fixture runtime notice' };
  const runtime = apiClient(instance.baseUrl, application.data.token);
  const homePost = await runtime.post(channel(home), body);
  assert.equal(homePost.status, 201);
  assert.equal(homePost.data.author_id, application.data.application.botUserId);
  const destinations = [await runtime.post(channel(alpha), body), await runtime.post(channel(beta), body)];
  for (const [result, installed] of destinations.map((result, index) => [result, [first, second][index]])) {
    assert.equal(result.status, 201);
    const child = await db.get('SELECT bot_user_id FROM bot_applications WHERE id=?', [installed.childApplicationId]);
    assert.equal(result.data.author_id, child.bot_user_id);
  }
  assert.notEqual(destinations[0].data.author_id, destinations[1].data.author_id);

  assert.equal((await runtime.post(channel(notes), body)).data.error.code, 'INSUFFICIENT_SCOPE');
  assert.equal((await runtime.post(channel(unpublished), body)).status, 403);
  assert.equal((await runtime.get(channel(alpha))).status, 403, 'the source credential has no destination read binding');
  assert.equal((await runtime.post(dev + '/applications/' + first.childApplicationId + '/gateway-ticket', {})).status, 403);
  assert.equal((await runtime.post('/api/bot/channels/' + alpha.channelId + '/messages', body)).status, 403);

  const childCredential = 'UPDATE developer_api_keys SET scopes=? WHERE bot_application_id=? AND status=?';
  await db.run(childCredential, [JSON.stringify(['messages:read']), first.childApplicationId, 'active']);
  assert.equal((await runtime.post(channel(alpha), body)).data.error.code, 'INSUFFICIENT_SCOPE');
  await db.run(childCredential, [JSON.stringify(['messages:read', 'messages:write']), first.childApplicationId, 'active']);

  await db.run('INSERT INTO channel_permission_overrides (channel_id,permission,effect) VALUES (?,?,?)',
    [alpha.channelId, 'SEND_MESSAGES', 'deny']);
  assert.equal((await runtime.post(channel(alpha), body)).status, 403);
  await db.run('DELETE FROM channel_permission_overrides WHERE channel_id=?', [alpha.channelId]);
  const ts = new Date().toISOString();
  await db.run('INSERT INTO e2ee_group_sessions (id,epoch,created_by,created_at,updated_at) VALUES (?,?,?,?,?)',
    [alpha.channelId, 1, manager.user.id, ts, ts]);
  assert.equal((await runtime.post(channel(alpha), body)).data.error.code, 'E2EE_VALIDATION_ERROR');
  await db.run('DELETE FROM e2ee_group_sessions WHERE id=?', [alpha.channelId]);
  assert.equal(Number((await db.get('SELECT COUNT(*) AS n FROM messages WHERE channel_id=?', [alpha.channelId])).n), 1);

  const sourceCredential = apps + '/' + appId + '/credential';
  assert.equal((await owner.put(sourceCredential, { scopes: ['messages:read'] })).status, 200);
  assert.equal((await runtime.post(channel(alpha), body)).data.error.code, 'INSUFFICIENT_SCOPE');
  assert.equal((await owner.put(sourceCredential, { scopes: ['messages:write'] })).status, 200);
  assert.equal((await runtime.post(channel(alpha), body)).status, 201, 'the exact remaining write intersection is enough');

  assert.equal((await manager.del(installs + '/installations/' + first.id)).status, 200);
  assert.equal((await runtime.post(channel(alpha), body)).status, 403);
  assert.equal((await runtime.post(channel(beta), body)).status, 201, 'uninstall only removes the chosen grant');
  const issued = await owner.post(apps + '/' + appId + '/rotate-token', {});
  assert.equal(issued.status, 200);
  assert.equal((await runtime.post(channel(beta), body)).status, 401);
  assert.equal((await apiClient(instance.baseUrl, issued.data.token).post(channel(beta), body)).status, 201);
});
