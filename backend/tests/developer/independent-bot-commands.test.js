'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { startInstance, apiClient, registerUser } = require('../helpers/instance');

test('one app command answers installed text channels without affecting legacy commands', async t => {
  // Opt-in QA uses a disposable, loopback-only MySQL fixture. Never inherit
  // an operator's database variables in this test.
  const env = process.env.TRYCORD_COMMAND_TEST_MYSQL === '1' ? {
    DB_CLIENT: 'mysql', DB_HOST: '127.0.0.1', DB_PORT: '34998', DB_NAME: 'fixture_commands',
    DB_USER: 'fixture', DB_PASSWORD: 'disposable-only-fixture', DB_SSL: 'false',
  } : {};
  const instance = await startInstance({ jobs: false, client: false, publicSite: false, env });
  t.after(() => instance.stop());
  const owner = await registerUser(instance, 'command_publisher');
  const first = await registerUser(instance, 'command_first');
  const second = await registerUser(instance, 'command_second');
  const other = await registerUser(instance, 'command_other');
  const anon = apiClient(instance.baseUrl);
  const management = '/api/bot-applications';
  const routes = '/api/v1/applications/self/commands';
  const check = (res, status) => { assert.equal(res.status, status, JSON.stringify(res.status === status ? '' : res.data)); return res.data; };
  const created = check(await owner.post(management, { name: 'Global Aurora' }), 201);
  const otherApp = check(await owner.post(management, { name: 'Other app' }), 201);
  const bot = apiClient(instance.baseUrl, created.token);
  const otherBot = apiClient(instance.baseUrl, otherApp.token);
  const declaration = { name: 'status', description: 'Report state', response: 'App is {state}',
    options: [{name:'state',type:'choice',choices:['ready','busy'],required:true}] };
  check(await anon.get(routes), 401);
  check(await owner.put(routes, declaration), 403);
  check(await bot.put(routes, { ...declaration, name: '/status' }), 400);
  const { command } = check(await bot.put(routes, declaration), 200);
  assert.equal(command.applicationId, created.application.id);
  assert.deepEqual(check(await bot.get(routes), 200).commands, [command]);
  assert.deepEqual(check(await otherBot.get(routes), 200).commands, []);
  check(await otherBot.del(routes + '/' + command.id), 404);

  const make = async (manager, name) => check(await manager.post('/api/servers', { name }), 200);
  const a = await make(first, 'Command Alpha');
  const b = await make(second, 'Command Beta');
  const c = await make(other, 'Not Installed');
  const inputPath = channel => '/api/channels/' + channel.channelId + '/messages';
  async function catalog(client, where) {
    const res = await client.get(inputPath(where) + '/slash-commands');
    assert.equal(res.headers.get('cache-control'), 'no-store');
    return check(res, 200).commands;
  }
  async function send(client, channel, content) {
    const res = await client.post(inputPath(channel), { content });
    assert.ok(res.ok, JSON.stringify(res.data));
  }
  async function findReplies(channel) {
    return instance.db.all(`SELECT m.content FROM messages m JOIN users u ON u.id=m.author_id
      WHERE m.channel_id=? AND u.is_bot=1 ORDER BY m.seq`, [channel.channelId]);
  }
  async function untilReplies(channel, expected) {
    for (let n = 0; n < 60; n++) {
      if ((await findReplies(channel)).length >= expected.length) break;
      await new Promise(resolve => setTimeout(resolve,25));
    }
    assert.deepEqual((await findReplies(channel)).map(r => r.content), expected);
  }
  const link = management + '/install/' + created.application.installCode;
  const install = async (manager, dest) => {
    const review = check(await manager.get(link), 200);
    return check(await manager.post(link + '/accept', {serverId:dest.serverId,revision:review.revision}), 201).installation;
  };
  const installA = await install(first, a);
  await install(second, b);
  check(await anon.get(inputPath(a) + '/slash-commands'), 401);
  check(await other.get(inputPath(a) + '/slash-commands'), 403);
  const expected = [{
    name:'status', description:'Report state', appName:'Global Aurora',
    options:[{ name:'state',type:'choice',required:true,choices:['ready','busy'] }],
  }];
  assert.deepEqual(await catalog(first,a),expected);
  assert.deepEqual(await catalog(second,b),expected);
  assert.deepEqual(await catalog(other,c),[]);

  await send(other, c, '/status state=ready');
  await send(first, a, '/status state=ready');
  await send(second, b, '/status state=busy');
  await untilReplies(a, ['App is ready']);
  await untilReplies(b, ['App is busy']);
  assert.deepEqual(await findReplies(c), []);
  const stamp = new Date().toISOString();
  await instance.db.run('INSERT INTO e2ee_group_sessions (id,epoch,created_by,created_at,updated_at) VALUES (?,?,?,?,?)',
    [b.channelId,1,second.user.id,stamp,stamp]);
  assert.deepEqual(await catalog(second,b),[]);
  const encryptedChannel = await instance.db.get('SELECT * FROM channels WHERE id=?', [b.channelId]);
  await assert.rejects(require('../../src/services/bots').respond(b.serverId, encryptedChannel, '/status state=ready'),
    { code:'E2EE_VALIDATION_ERROR' });
  assert.deepEqual((await findReplies(b)).map(r => r.content), ['App is busy']);
  await instance.db.run('DELETE FROM e2ee_group_sessions WHERE id=?', [b.channelId]);

  const changed = check(await bot.put(routes, { ...declaration, response:'State: {state}' }), 200).command;
  assert.equal(changed.id, command.id);
  await send(first, a, '/status state=busy');
  await untilReplies(a, ['App is ready', 'State: busy']);
  await instance.db.run('INSERT INTO channel_permission_overrides (channel_id,permission,effect) VALUES (?,?,?)',
    [a.channelId, 'SEND_MESSAGES', 'deny']);
  assert.deepEqual(await catalog(first,a),[]);
  await send(first, a, '/status state=ready'); // A community owner can post despite this override.
  await send(second, b, '/status state=ready');
  await untilReplies(b, ['App is busy', 'State: ready']);
  assert.deepEqual((await findReplies(a)).map(r => r.content), ['App is ready', 'State: busy']);
  await instance.db.run('DELETE FROM channel_permission_overrides WHERE channel_id=?', [a.channelId]);

  const legacyBase = '/api/v1/communities/' + a.serverId + '/applications';
  const legacy = check(await first.post(legacyBase, { name:'Local app', scopes:['messages:write'] }), 201);
  const localPath = legacyBase + '/' + legacy.application.id + '/commands';
  const local = check(await first.put(localPath, { name:'status', response:'Local wins' }), 200).command;
  assert.deepEqual(await catalog(first,a),[]); // The legacy declaration wins and is typed as before.
  await send(first, a, '/status');
  await untilReplies(a, ['App is ready', 'State: busy', 'Local wins']);
  check(await first.del(localPath + '/' + local.id), 200);

  check(await first.del(management + '/installations/' + installA.id), 200);
  assert.deepEqual(await catalog(first,a),[]);
  assert.deepEqual(await catalog(second,b),expected);
  await send(first, a, '/status state=ready');
  await send(second, b, '/status state=ready');
  await untilReplies(b, ['App is busy', 'State: ready', 'State: ready']);
  assert.deepEqual((await findReplies(a)).map(r => r.content), ['App is ready', 'State: busy', 'Local wins']);
  check(await bot.del(routes + '/' + command.id), 200);
  assert.deepEqual(check(await bot.get(routes), 200).commands, []);
  await send(second, b, '/status state=ready');
  await new Promise(resolve => setTimeout(resolve,100));
  assert.equal((await findReplies(b)).length, 3);

  const openapi = check(await anon.get('/api/v1/openapi.json'), 200);
  assert.ok(openapi.paths['/applications/self/commands'].put);
});
