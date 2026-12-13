'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const dgram = require('node:dgram');
const relay = require('../../src/services/voice/relay');
const registry = require('../../src/services/voice/registry');
const config = require('../../src/services/voice/config');
const { localBindAddress } = require('../../src/services/voice/address');

function listener(host = '127.0.0.1') {
  const socket = dgram.createSocket(host.includes(':') ? 'udp6' : 'udp4');
  return new Promise((resolve, reject) => {
    socket.once('error', reject);
    socket.bind(0, host, () => resolve(socket));
  });
}
function close(socket) {
  return new Promise(resolve => socket.close(resolve));
}
function resetEnv() {
  process.env.TRYCORD_TURN_HOST = '127.0.0.1';
  process.env.TRYCORD_VOICE_PROCESS_PORT = '0';
  delete process.env.TRYCORD_VOICE_PUBLIC_URL;
  delete process.env.TRYCORD_VOICE_PUBLIC_URL_V4;
  delete process.env.TRYCORD_VOICE_PUBLIC_URL_V6;
  delete process.env.TRYCORD_VOICE_RELAY_PROBE_HOST;
}

test('the fallback relay reports bind failure honestly and retries after the port frees', async (t) => {
  resetEnv();
  const taken = await listener();
  const port = taken.address().port;
  process.env.TRYCORD_TURN_PORT = String(port);
  t.after(() => relay.stopInHouse());
  const failed = await relay.ensureInHouse();
  assert.equal(failed.running, false);
  assert.equal(failed.reason, 'EADDRINUSE');
  await close(taken);
  const [first, second] = await Promise.all([relay.ensureInHouse(), relay.ensureInHouse()]);
  assert.equal(first.running, true);
  assert.equal(first.socket, second.socket);
  assert.equal((await relay.probeAddress('stun:127.0.0.1:' + port, 250)).ok, true);
  await relay.stopInHouse();
  assert.equal((await relay.probeAddress('stun:127.0.0.1:' + port, 150)).ok, false);
  assert.equal((await relay.ensureInHouse()).running, true);
});

test('one actual STUN reply counts when published and local URL are identical', async (t) => {
  resetEnv();
  const vacant = await listener();
  process.env.TRYCORD_TURN_PORT = String(vacant.address().port);
  await close(vacant);
  t.after(() => relay.stopInHouse());
  const result = await registry.check('mesh');
  assert.equal(result.ok, true, result.detail);
  assert.equal(result.degraded, true);
  assert.equal(result.results.length, 1);
  assert.equal(result.results[0].ok, true);
  assert.match(result.detail, /LAN-only/);
});

test('an internal UDP reply plus explicit publication can distinguish relay health from a simulated non-hairpin NAT', async (t) => {
  resetEnv();
  const vacant = await listener();
  process.env.TRYCORD_TURN_PORT = String(vacant.address().port);
  await close(vacant);
  t.after(() => relay.stopInHouse());
  process.env.TRYCORD_VOICE_PUBLIC_URL = 'https://voice.example.test';
  const original = relay.probeAddress;
  let realLocalProbe = false;
  const mock = t.mock.method(relay, 'probeAddress', async url => {
    if (url.includes('voice.example.test')) return { ok: false, url, detail: 'Advertised probe timed out (fixture).' };
    assert.match(url, /^stun:127\.0\.0\.1:/, 'the only UDP fixture use stays on loopback');
    const result = await original(url);
    realLocalProbe = result.ok;
    return result;
  });
  const result = await registry.check('mesh');
  assert.equal(realLocalProbe, true);
  assert.equal(result.ok, true);
  assert.equal(result.degraded, true);
  assert.match(result.detail, /NAT hairpin/);
  assert.equal(result.results[0].ok, false);
  mock.mock.restore();
});

test('both explicit IP families stay in ICE even when the bind uses an IPv4 interface', () => {
  resetEnv();
  process.env.TRYCORD_TURN_PORT = '5344';
  process.env.TRYCORD_VOICE_PUBLIC_URL = 'https://voice.example.test';
  process.env.TRYCORD_VOICE_PUBLIC_URL_V4 = '192.0.2.27';
  process.env.TRYCORD_VOICE_PUBLIC_URL_V6 = '2001:db8::27';
  const outcome = config.inHouseRelay();
  assert.equal(outcome.advertised, 'voice.example.test');
  assert.deepEqual(outcome.stunUrls, ['stun:voice.example.test:5344', 'stun:192.0.2.27:5344', 'stun:[2001:db8::27]:5344']);
  assert.equal(localBindAddress('::'), '::1');
  assert.equal(relay.parseIceUrl('turn:[::1]:5344?transport=udp').host, '::1');
  assert.equal(relay.parseIceUrl('stun:[::1]:99999'), null);
});

test('declared split relay is probed over real UDP and remains owned by its process', async (t) => {
  resetEnv();
  const turn = require('../../src/services/turn');
  const external = await turn.startBound({ host: '127.0.0.1', port: 0 });
  t.after(() => turn.stop());
  process.env.TRYCORD_TURN_PORT = String(external.address().port);
  process.env.TRYCORD_VOICE_RELAY_PROBE_HOST = '127.0.0.1';
  const state = await relay.ensureInHouse();
  assert.equal(state.running, true);
  assert.equal(state.managed, 'the configured relay service');
  assert.equal(state.socket, null, 'the API does not acquire a second UDP socket');
  await relay.stopInHouse();
  assert.equal((await relay.probeAddress('stun:127.0.0.1:' + external.address().port)).ok, true);
});
