// The relay the mesh reaches a peer through.
//
// Two things live here. The first is the reachability probe: a STUN binding
// request sent to an address, and the answer that says the address is alive.
// It is the check behind "the mesh cannot start a session", so it has to be a
// real exchange rather than a setting that was saved.
//
// The second is the in-house relay's lifecycle. The instance ships a STUN and
// TURN server (services/turn.js) and nothing else starts it, so the voice
// subsystem does: an instance whose mesh has no other way to reach a peer needs
// the relay it already runs.
//
// The credential for that relay is minted from the in-house secret and handed
// only to a session that belongs to the caller. The secret itself never leaves
// the process.

'use strict';

const dgram = require('dgram');
const crypto = require('crypto');
const { lookup } = require('node:dns/promises');
const address = require('./address');
const turn = require('../turn');

const MAGIC_COOKIE = 0x2112a442;
const BINDING_REQUEST = 0x0001;
const BINDING_RESPONSE = 0x0101;

// How long a reachability probe waits for an answer when the deployment has
// not said otherwise. A STUN binding request is one datagram to a host that
// may or may not answer; a couple of seconds is long enough for a working
// path and short enough that a dead one does not hold a join.
const DEFAULT_TIMEOUT_MS = 2000;

// How long a probe waits for an answer. A deployment with a slow path can
// give it longer; a test that is waiting on a closed port can give it less.
function probeTimeout() {
  const configured = Number(process.env.TRYCORD_VOICE_PROBE_TIMEOUT_MS);
  if (Number.isFinite(configured) && configured > 100) return configured;
  return DEFAULT_TIMEOUT_MS;
}

// An ICE server address, split into the parts a probe needs.
//
// The forms in the wild are stun:host, stun:host:port, turn:host:port and
// turn:host:port?transport=udp. A turns: address is TLS, which this probe
// cannot speak, and is reported as such rather than as a failure to answer.
function parseIceUrl(url) {
  const raw = String(url || '').trim();
  const match = /^(stun|stuns|turn|turns):(.+)$/i.exec(raw);
  if (!match) return null;

  const scheme = match[1].toLowerCase();
  const [authority, query] = match[2].split('?');
  const bracketed = /^\[([^\]]+)\](?::(\d+))?$/.exec(authority);
  const named = /^([^:]+)(?::(\d+))?$/.exec(authority);
  const parts = bracketed || named;
  if (!parts) return null;
  const host = parts[1];
  if (bracketed && address.familyOf(host) !== 6) return null;
  const port = parts[2] === undefined ? (scheme.endsWith('s') ? 5349 : 3478) : Number(parts[2]);
  if (!Number.isInteger(port) || port < 1 || port > 65535) return null;
  return { scheme, host, port, transport: new URLSearchParams(query).get('transport') || 'udp', url: raw };
}

function bindingRequest(transactionId) {
  const message = Buffer.alloc(20);
  message.writeUInt16BE(BINDING_REQUEST, 0);
  message.writeUInt16BE(0, 2);
  message.writeUInt32BE(MAGIC_COOKIE, 4);
  transactionId.copy(message, 8);
  return message;
}

// Ask an address whether it is there.
//
// The answer is a binding response carrying the transaction id that was sent,
// so a stray packet cannot be mistaken for one. A timeout is a failure to
// answer, and is reported as such: an address that does not answer is not a
// relay, however well it is configured.
async function probeAddress(url, timeoutMs) {
  const target = parseIceUrl(url);
  if (!target) return { ok: false, url: String(url || ''), detail: 'That is not an ICE server address.' };
  if (target.scheme.endsWith('s') || target.transport !== 'udp') {
    return { ok: false, url: target.url, detail: 'This probe supports UDP STUN only, not TLS or TCP.' };
  }
  const family = address.familyOf(target.host);
  let endpoints;
  try {
    endpoints = family ? [{ address: target.host, family }] : await lookup(target.host, { all: true });
  } catch {
    return { ok: false, url: target.url, detail: 'The ICE hostname could not be resolved.' };
  }
  const candidates = endpoints.filter((endpoint, index) => endpoints.findIndex(other => endpoint.family === other.family) === index);
  if (!candidates.length) return { ok: false, url: target.url, detail: 'The ICE hostname resolved to no addresses.' };
  const timeout = timeoutMs || probeTimeout();
  // Ask the IPv4 and IPv6 destinations independently. A failed IPv4 path
  // must not hide a working IPv6 publication, or the reverse.
  const results = await Promise.all(candidates.map(endpoint => probeEndpoint(target, endpoint, timeout)));
  return results.find(result => result.ok) || results[0];
}

function probeEndpoint(target, endpoint, timeout) {
  return new Promise(resolve => {
    const socket = dgram.createSocket(endpoint.family === 6 ? 'udp6' : 'udp4');
    const transactionId = crypto.randomBytes(12);
    let settled = false;
    const finish = result => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try { socket.close(); } catch { /* already closed */ }
      resolve(Object.assign({ url: target.url, host: target.host, port: target.port }, result));
    };
    const destination = address.iceAddress(endpoint.address, target.port);
    const timer = setTimeout(() => finish({
      ok: false, detail: 'Nothing answered a binding request at ' + destination + '.',
    }), timeout);
    const normalize = ip => address.familyOf(ip) === 6 ? new URL('http://[' + ip + ']').hostname : ip;
    socket.on('message', (message, source) => {
      if (source.port !== target.port || normalize(source.address) !== normalize(endpoint.address)
        || message.length < 20 || message.readUInt16BE(0) !== BINDING_RESPONSE
        || message.readUInt32BE(4) !== MAGIC_COOKIE || 20 + message.readUInt16BE(2) !== message.length
        || !message.subarray(8, 20).equals(transactionId)) return;
      finish({ ok: true, detail: 'The address answered a binding request at ' + destination + '.' });
    });
    const errorResult = error => finish({ ok: false, detail: 'The binding request at ' + destination
      + ' failed: ' + error.message });
    socket.on('error', errorResult);
    socket.send(bindingRequest(transactionId), target.port, endpoint.address, error => {
      if (error) errorResult(error);
    });
  });
}

// The in-house relay, and whether this process is running it.
//
// The socket is kept here rather than in the relay module, which starts a
// server and forgets its handle: without it the server could not be stopped
// again.
let inHouse = null;
let starting = null;

// The voice process, when one is running.
//
// The answer is a small description of the service it is already running:
// the address it listens on, the address it publishes, and the fact that it
// is somebody else's socket, so nobody here tries to close it.
async function managedElsewhere() {
  const port = Number(process.env.TRYCORD_VOICE_PROCESS_PORT || 9973);
  const host = String(process.env.TRYCORD_VOICE_PROCESS_HOST || '127.0.0.1').trim();
  if (!port || !host) return null;

  let answer;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1500);
    try { answer = await fetch('http://' + address.iceAddress(host, port) + '/status', { signal: controller.signal }); }
    finally { clearTimeout(timer); }
  } catch {
    // No voice process, or it is not answering. The API starts its own.
    return null;
  }
  if (!answer.ok) return null;

  let state = null;
  try { state = await answer.json(); } catch { return null; }
  const engine = state && state.engine;
  if (!engine || !engine.running) return null;

  return {
    host: String(engine.host || '0.0.0.0'),
    port: Number(engine.port || 3478),
    realm: String(engine.realm || 'trycord-turn'),
    running: true,
    socket: null,
    startedAt: Date.now(),
    managed: 'the voice process',
    reason: '',
  };
}

async function ensureInHouse() {
  if (inHouse?.running) return inHouse;
  if (starting) return starting;
  starting = (async () => {
    const cfg = require('./config').inHouseRelay();
    const declared = String(process.env.TRYCORD_VOICE_RELAY_PROBE_HOST || '').trim();
    if (declared) {
      // A separate container's management interface stays loopback-only.
      // Probe the deployment-declared service using UDP and never start a
      // second competing relay in the API container.
      const answer = await probeAddress('stun:' + address.iceAddress(declared, cfg.port));
      inHouse = { host: declared, port: cfg.port, realm: cfg.realm, running: answer.ok, socket: null,
        startedAt: null, managed: 'the configured relay service', reason: answer.ok ? '' : answer.detail };
      return inHouse;
    }
    const managed = await managedElsewhere();
    if (managed) {
      inHouse = managed;
      return inHouse;
    }
    try {
      const socket = await turn.startBound({ host: address.unbracket(cfg.host), port: cfg.port });
      const bound = socket.address();
      socket.unref();
      inHouse = { host: bound.address, port: bound.port, realm: cfg.realm, running: true,
        socket, startedAt: Date.now(), reason: '' };
      socket.once('close', () => { if (inHouse?.socket === socket) inHouse = null; });
    } catch (error) {
      inHouse = { host: cfg.host, port: cfg.port, realm: cfg.realm, running: false,
        socket: null, startedAt: null, reason: error?.code || 'the relay could not be started' };
    }
    return inHouse;
  })().finally(() => { starting = null; });
  return starting;
}

function localAddress() {
  const state = inHouseState();
  return state ? address.localBindAddress(state.host) : null;
}

function localPort() {
  return inHouseState()?.port ?? require('./config').inHouseRelay().port;
}

function inHouseState() {
  if (!inHouse) return null;
  return {
    running: inHouse.running,
    host: inHouse.host,
    port: inHouse.port,
    realm: inHouse.realm,
    startedAt: inHouse.startedAt,
    reason: inHouse.reason || '',
    // Who owns the socket. The voice process owns it when it is running, and
    // this process must not close a socket it did not open.
    managed: inHouse.managed || 'this process',
  };
}

// Stop the relay this process started.
//
// A relay the voice process owns is left alone: it is not this process's
// socket, and closing it would take the service down for everybody.
async function stopInHouse() {
  if (starting) await starting;
  const owner = inHouse;
  inHouse = null;
  if (!owner?.socket || owner.managed) return;
  await new Promise(resolve => {
    owner.socket.once('close', resolve);
    turn.stop();
  });
}

module.exports = {
  localAddress,
  localPort,
  parseIceUrl,
  probeAddress,
  ensureInHouse,
  inHouseState,
  stopInHouse,
  DEFAULT_TIMEOUT_MS,
};
