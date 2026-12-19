'use strict';

const http = require('node:http');
const https = require('node:https');
const guard = require('./guard');
const netguard = require('../netguard');

const MAX_BYTES = 192 * 1024;
const TIMEOUT = 5000;

async function request(peerOrigin, path, body) {
  const origin = new URL(await guard.validateOrigin(peerOrigin));
  // Social traffic carries account ids. Require TLS except for explicit
  // disposable/local configurations against a literal loopback address.
  const localhost = origin.hostname === '127.0.0.1' || origin.hostname === '[::1]';
  if (origin.protocol !== 'https:' && !(localhost && guard.allowLocalhost())) return null;
  if (origin.pathname !== '/' || origin.search || origin.hash) return null;
  const target = new URL(path, origin);
  const bytes = body === undefined ? null : Buffer.from(JSON.stringify(body));
  const allowLocalhost = localhost && guard.allowLocalhost();
  const client = target.protocol === 'https:' ? https : http;
  return new Promise((resolve) => {
    let timer;
    function finish(value) { clearTimeout(timer); resolve(value); }
    const req = client.request(target, {
      method: bytes ? 'POST' : 'GET',
      agent: false,
      lookup: (hostname, flags, done) => netguard.guardedLookup(
        hostname, { ...flags, trycordAllowLocalhost: allowLocalhost }, done
      ),
      headers: { Accept: 'application/json', ...(bytes
        ? { 'Content-Type': 'application/json', 'Content-Length': bytes.length } : {}) },
    }, (res) => {
      if (res.statusCode < 200 || res.statusCode >= 300
          || !String(res.headers['content-type'] || '').toLowerCase().includes('application/json')) {
        res.destroy();
        return finish(null);
      }
      const chunks = [];
      let count = 0;
      res.on('data', chunk => {
        count += chunk.length;
        if (count > MAX_BYTES) { res.destroy(); return finish(null); }
        chunks.push(chunk);
      });
      res.on('end', () => {
        try { finish(JSON.parse(Buffer.concat(chunks).toString('utf8'))); }
        catch { finish(null); }
      });
      res.on('aborted', () => finish(null));
      res.on('error', () => finish(null));
    });
    timer = setTimeout(() => { req.destroy(); finish(null); }, TIMEOUT);
    req.on('error', () => finish(null));
    req.end(bytes || undefined);
  });
}

module.exports = { request };
