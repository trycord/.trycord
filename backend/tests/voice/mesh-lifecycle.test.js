'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { closedPort, voiceInstance, voiceChannel, joinCommunity } = require('./helpers');
const relay = require('../../src/services/voice/relay');

test('an authorized member can join, leave and rejoin against the actual in-house relay', async (t) => {
  const port = await closedPort();
  const { instance, owner, member } = await voiceInstance({ env: {
    TRYCORD_TURN_HOST: '127.0.0.1',
    TRYCORD_TURN_PORT: String(port),
    TRYCORD_VOICE_PUBLIC_URL: '127.0.0.1',
    TRYCORD_VOICE_PROCESS_PORT: '0',
  } });
  t.after(async () => { await relay.stopInHouse(); await instance.stop(); });
  const { channelId, joinCode } = await voiceChannel(owner);
  await joinCommunity(member, joinCode);
  const path = '/api/voice/channels/' + channelId;
  const first = await member.post(path + '/mesh-join', {});
  assert.equal(first.status, 201, JSON.stringify(first.data));
  assert.equal(first.data.provider, 'mesh');
  assert.equal((await member.get(path + '/mesh-peers')).data.count, 1);
  assert.equal((await member.post(path + '/mesh-leave', {})).status, 200);
  assert.equal((await member.get(path + '/mesh-peers')).data.count, 0);
  const second = await member.post(path + '/mesh-join', {});
  assert.equal(second.status, 201, JSON.stringify(second.data));
  assert.ok(second.data.sessionId);
  assert.notEqual(second.data.sessionId, first.data.sessionId);
  assert.equal((await member.get(path + '/mesh-peers')).data.count, 1);
  const caps = await member.get('/api/voice/capabilities');
  assert.equal(caps.data.voiceVideo.available, true);
  assert.equal(caps.data.voiceVideo.reason, 'degraded', 'local testing is not public reachability proof');
});

test('closing a second authenticated window does not remove a live voice seat', async (t) => {
  const Ws = require('ws');
  const { once } = require('node:events');
  const port = await closedPort();
  const { instance, owner, member } = await voiceInstance({ env: {
    TRYCORD_TURN_HOST: '127.0.0.1',
    TRYCORD_TURN_PORT: String(port),
    TRYCORD_VOICE_PUBLIC_URL: '127.0.0.1',
    TRYCORD_VOICE_PROCESS_PORT: '0',
  } });
  t.after(async () => { await relay.stopInHouse(); await instance.stop(); });
  const { channelId, joinCode } = await voiceChannel(owner);
  await joinCommunity(member, joinCode);
  const path = '/api/voice/channels/' + channelId;
  async function connect() {
    const { data } = await member.post('/api/auth/ws/ticket', {});
    const ws = new Ws('ws://127.0.0.1:' + instance.port + '/?ticket=' + data.ticket);
    t.after(() => ws.terminate());
    await once(ws, 'open');
    // Prove the socket has finished asynchronous authentication. The open
    // event alone precedes the database/session check in the gateway.
    const registered = new Promise(resolve => ws.on('message', raw => {
      if (JSON.parse(raw.toString()).type === 'voice-resume-fixture') resolve();
    }));
    const ping = setInterval(() => global.voiceRelayBridge.sendToUser(member.user.id, { type: 'voice-resume-fixture' }), 20);
    const deadline = AbortSignal.timeout(2000);
    try {
      await Promise.race([registered, new Promise((_, reject) => {
        deadline.addEventListener('abort', () => reject(new Error('WebSocket registration timed out')), { once: true });
      })]);
    } finally { clearInterval(ping); }
    return ws;
  }
  const main = await connect();
  const side = await connect();
  assert.equal((await member.post(path + '/mesh-join', {})).status, 201);
  side.close();
  await once(side, 'close');
  assert.equal((await member.get(path + '/mesh-peers')).data.count, 1);
  main.close();
  await once(main, 'close');
  assert.equal((await member.get(path + '/mesh-peers')).data.count, 0);
});
