'use strict';

const DEFAULT_TIMEOUT_MS = 4000;
const ANNOUNCE_MS = 1000;
const RETRY_AFTER_SECONDS = 3;

function timeoutMs(value) {
  const ms = Number(value);
  return Number.isInteger(ms) && ms >= 1500 && ms <= 120000 ? ms : DEFAULT_TIMEOUT_MS;
}

function maintenance(res, fields = {}) {
  return res.status(503).set({
    'Cache-Control': 'no-store',
    'Retry-After': String(RETRY_AFTER_SECONDS),
    Connection: 'close',
  }).json({
    ...fields,
    ok: false,
    status: 'draining',
    retryAfter: RETRY_AFTER_SECONDS,
    error: { code: 'MAINTENANCE', message: 'This instance is restarting. Try again shortly.' },
  });
}

function createShutdown(server, { timeout, announcement = ANNOUNCE_MS }) {
  const sockets = new Set();
  server.on('connection', socket => {
    sockets.add(socket);
    socket.once('close', () => sockets.delete(socket));
  });
  const cleanups = [];

  let draining = false;
  let closing;
  const isDraining = () => draining;
  function close({ gateway, stopWork, closeDatabase }) {
    if (closing) return closing;
    draining = true;
    // Timers are stopped synchronously; tasks already started may still finish.
    cleanups.forEach(stop => stop());
    let deadline;
    const whenTimedOut = new Promise(resolve => {
      deadline = setTimeout(() => {
        // Only at deadline do we interrupt accepted traffic or an unresponsive
        // close handshake; Node's closeAllConnections misses upgraded sockets.
        gateway.terminate();
        for (const socket of sockets) socket.destroy();
        resolve(false);
      }, timeout);
    });
    const http = new Promise(resolve => {
      setTimeout(() => {
        server.close(() => resolve());
        server.closeIdleConnections?.();
      }, announcement);
    });
    const settled = Promise.allSettled([http, gateway.drain(), stopWork()]).then(async results => {
      const problem = results.find(result => result.status === 'rejected');
      await closeDatabase();
      if (problem) throw problem.reason;
      return true;
    });
    closing = Promise.race([settled, whenTimedOut]).finally(() => clearTimeout(deadline));
    return closing;
  }
  return { isDraining, close, onDrain: stop => cleanups.push(stop) };
}

module.exports = { createShutdown, maintenance, timeoutMs, RETRY_AFTER_SECONDS };
