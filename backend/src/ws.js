// Realtime gateway: authenticated sockets join channels or DM conversations, post
// channel messages, send typing signals, and receive broadcasts. Shares the HTTP server.
//
// This file is the composition root and nothing else. It creates the WebSocket server,
// authenticates a connection, wires the pieces together and runs the heartbeat. Every
// question it used to answer - who is connected, which room is this socket in, who hears
// about a presence flip, what a client may ask for, how a handshake token is issued -
// now lives in a module named for that question, under ./ws/.
//
// Handshake security:
//   - Clients POST /api/auth/ws/ticket for a short-lived (60s), single-use ticket, then
//     connect with ?ticket=... The JWT never appears in a URL (it would leak through
//     logs, proxies, and referrers).
//   - Legacy ?token= sockets are refused outright.
//   - The ticket's claims are re-validated against revocation and the password-changed /
//     sign-out markers before the socket is tracked.
//
// Resource limits (each verified socket is still just one peer):
//   - maxPayload caps incoming frames at WS_MAX_PAYLOAD.
//   - Per-socket message rate limiting with a strike escalation that ends in a close(1008)
//     if the flood persists. See ./ws/frames.js.
//   - Per-user connection cap: the newest connection wins, the oldest open socket is
//     terminated, so reconnect storms cannot pin a user offline. See ./ws/registry.js.
//   - Heartbeat pings every 30s; unresponsive sockets are terminated.

const WebSocket = require('ws');
const db = require('./db');
const { now } = require('./util');
const { tokenStale, enforced: authEnforced } = require('./middleware/auth');
const voiceMesh = require('./services/voice-mesh');
const gateway = require('./services/developer/gateway');

const createTickets = require('./ws/tickets');
const createRegistry = require('./ws/registry');
const createRooms = require('./ws/rooms');
const createPresence = require('./ws/presence');
const createFrames = require('./ws/frames');
const { RETRY_AFTER_SECONDS } = require('./shutdown');

// 200 KB is generous for JSON chat traffic and far too small to buffer abuse.
const MAX_PAYLOAD = parseInt(process.env.WS_MAX_PAYLOAD || '', 10) || 200 * 1024;
const HEARTBEAT_MS = 30 * 1000;

function createGateway(server) {
  const wss = new WebSocket.Server({ noServer: true, maxPayload: MAX_PAYLOAD });

  let draining = false;
  let closing;
  const inFlight = new Set();
  function track(work) {
    inFlight.add(work);
    work.then(() => inFlight.delete(work), () => inFlight.delete(work));
  }

  const tickets = createTickets();
  const registry = createRegistry();
  const rooms = createRooms({ registry });
  const presence = createPresence({ registry });
  const frames = createFrames({ rooms, registry });

  // The registry cannot call presence directly without the two importing each other. The
  // gateway owns the wiring, so the dependency runs one way: registry knows a hook
  // exists, presence knows a registry exists, and neither knows about the other.
  //
  // Connection is also the honest moment to record "last seen": a socket opening
  // is real activity, while writing the column on every HTTP request would be a
  // row update per page load for a value that only orders an offline friend list.
  // Failures are swallowed; a timestamp that cannot be written must not cost the
  // socket that was just accepted.
  const touchActive = (userId) => {
    db.run('UPDATE users SET last_active_at = ? WHERE id = ?', [now(), String(userId)]).catch(() => {});
  };
  registry.setPresenceHooks({
    onFirstOpen: (userId) => {
      touchActive(userId);
      presence.announceQuiet(userId, 'online');
    },
    onLastClose: (userId) => {
      touchActive(userId);
      presence.announceQuiet(userId, 'offline');
    },
  });

  // An application's handshake.
  //
  // The ticket is spent here and nowhere else, and the application is read
  // again: a ticket issued before the application was disabled, or before its
  // token was revoked, must not open a socket afterwards.
  async function authenticateApplication(ws, params) {
    const ticket = params.get('ticket');
    if (!ticket) {
      ws.close(1008, 'ticket required');
      return null;
    }
    const application = await gateway.applicationFor(ticket);
    if (!application) {
      ws.close(1008, 'invalid or expired ticket');
      return null;
    }
    return application;
  }

  // Reject a handshake before a socket is ever tracked. Returns the claims, or null with
  // the reason already sent as a close frame.
  async function authenticate(ws, params) {
    // Backwards-incompatible on purpose: bearer JWTs never belong in URLs.
    if (params.get('token')) {
      ws.close(1008, 'token auth is not supported');
      return null;
    }
    const ticket = params.get('ticket');
    if (!ticket) {
      ws.close(1008, 'ticket required');
      return null;
    }
    const claims = tickets.consume(ticket);
    if (!claims) {
      ws.close(1008, 'invalid or expired ticket');
      return null;
    }

    if (claims.jti) {
      const revoked = await db.get('SELECT 1 FROM revoked_tokens WHERE jti = ?', [claims.jti]);
      if (revoked) {
        ws.close(1008, 'session revoked');
        return null;
      }
    }
    // Mirror the HTTP layer: tickets issued before a password change or "sign out
    // everywhere" are dead. Socket sessions must never outlive them.
    const row = await db.get(
      'SELECT password_changed_at, sessions_invalidated_at, enforcement_state, enforcement_expires_at,'
      + ' email_verified_at, session_version FROM users WHERE id = ?',
      [claims.id]
    );
    if (!row) {
      ws.close(1008, 'user not found');
      return null;
    }
    if (tokenStale(claims, row)) {
      ws.close(1008, 'session revoked');
      return null;
    }
    // The session version rides in the ticket exactly as it rides in the bearer
    // token, and is judged the same way. The timestamp markers alone are whole-second
    // and a ticket issued and spent inside the second a revoke-others landed would
    // otherwise connect with a credential the HTTP layer already refuses.
    if (claims.sv !== undefined && Number(claims.sv) !== Number(row.session_version || 0)) {
      ws.close(1008, 'session revoked');
      return null;
    }
    // A socket cannot open while the account is under enforcement, matching the HTTP gate
    // exactly (same helper, same semantics).
    if (authEnforced(claims, row)) {
      ws.close(1008, 'account enforced');
      return null;
    }
    return { claims, row };
  }

  wss.on('connection', (ws, req) => {
    let params;
    try {
      params = new URL(`ws://${req.headers.host}${req.url}`).searchParams;
    } catch {
      ws.close();
      return;
    }

    // An application connects with a ticket of its own, not a session.
    //
    // A bot has no session: it has a token, and the token is its own. The
    // handshake is the same shape as a user's - a short-lived, single-use
    // ticket - so the token never rides in a URL.
    if (params.get('application')) {
      track(authenticateApplication(ws, params).then((application) => {
        if (!application || draining || ws.readyState !== WebSocket.OPEN) return;
        const connection = gateway.register(application, ws);
        ws.gatewayConnection = connection;

        ws.on('close', () => gateway.unregister(connection));
        ws.on('error', () => { /* avoid an uncaught from racing terminate() */ });

        ws.on('message', (raw) => {
          if (draining) return;
          let data;
          try { data = JSON.parse(raw); } catch { return; }
          if (!data || typeof data !== 'object') return;
          if (data.op === 'subscribe' || data.type === 'subscribe') {
            const events = gateway.subscribe(connection, data.events);
            try {
              ws.send(JSON.stringify({
                op: 'subscribed',
                events,
                application: application.applicationId,
                community: application.communityId,
              }));
            } catch { /* the socket is gone */ }
            return;
          }
          if (data.op === 'ping' || data.type === 'ping') {
            try { ws.send(JSON.stringify({ op: 'pong', at: Date.now() })); } catch { /* gone */ }
          }
        });
      }).catch(() => ws.close()));
      return;
    }

    track(authenticate(ws, params).then((auth) => {
      if (!auth || draining || ws.readyState !== WebSocket.OPEN) return;
      const { claims: user, row } = auth;

      ws.user = user;
      // Authoritative verification state for this socket. Cached, and re-read on demand
      // by the frame handler, so verifying mid-session unblocks without a reconnect.
      ws.verified = !!row.email_verified_at;
      ws.dmIds = new Set();
      ws.msgTimes = [];
      ws.strikes = 0;
      ws.isAlive = true;
      ws.on('pong', () => { ws.isAlive = true; });
      ws.on('error', () => { /* avoid an uncaught from racing terminate() */ });

      registry.enforceCap(ws, user.id);
      registry.trackOpen(ws, user.id);

      ws.on('close', () => {
        rooms.leaveRoom(ws);
        rooms.leaveServerRoom(ws);
        require('./services/voice/relay-live').leaveSocket(ws);
        registry.trackClose(ws, user.id);
        // Closing one tab (or a popout) is not leaving the account's room.
        if (!registry.isOnline(user.id)) voiceMesh.cleanupUser(user.id);
      });

      ws.on('message', (raw) => {
        if (draining) return;
        const now=Date.now();
        let data;
        if(ws.relayWatch&&raw.length<=512){
          try { data=JSON.parse(raw); } catch { /* standard budget still applies */ }
          const fast=require('./services/voice/relay-live').admitFastInput(ws,user.id,data,now);
          if(fast!==null){
            if(fast)require('./services/voice/relay-live').input(ws,user.id,data);
            return;
          }
        }
        if(!frames.admitFrame(ws,now))return;
        if(data===undefined){try { data = JSON.parse(raw); } catch { return; }}
        track(frames.dispatch(ws, user, data).catch(() => { /* malformed payload: ignore */ }));
      });
    }).catch(() => ws.close()));
  });

  server.on('upgrade', (req, socket, head) => {
    if (draining) {
      socket.end('HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\nCache-Control: no-store\r\nRetry-After: ' + RETRY_AFTER_SECONDS + '\r\nContent-Length: 0\r\n\r\n');
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
  });

  // Heartbeat: sockets that miss a ping/pong round are dead weight. The interval is
  // unref'd so it never keeps the process alive on its own.
  const heartbeat = setInterval(() => {
    wss.clients.forEach((c) => {
      if (c.isAlive === false) {
        try { c.terminate(); } catch { /* already gone */ }
        return;
      }
      c.isAlive = false;
      try { c.ping(); } catch { c.terminate(); }
    });
  }, HEARTBEAT_MS);
  heartbeat.unref();

  function drain() {
    if (closing) return closing;
    draining = true;
    clearInterval(heartbeat);
    require('./services/voice/relay-live').stopAll();
    for (const ws of wss.clients) {
      // Sockets still authenticating do not yet have the ordinary error handler.
      ws.on('error', () => {});
      ws.close(1012, 'Service restart');
    }
    closing = Promise.all([
      new Promise(resolve => wss.close(resolve)),
      Promise.allSettled([...inFlight]),
    ]);
    return closing;
  }

  return {
    drain,
    terminate: () => { for (const ws of wss.clients) ws.terminate(); },
    broadcast: rooms.broadcast,
    broadcastDm: rooms.broadcastDm,
    broadcastServer: rooms.broadcastServer,
    sendToUser: registry.sendToUser,
    isOnline: registry.isOnline,
    getPresence: registry.getPresence,
    // Push a new effective presence to everyone who is allowed to see this
    // account. Used when the account changes its own state while connected;
    // the connect/disconnect hooks call the same path.
    announcePresence: (userId) => presence.announceQuiet(userId, registry.isOnline(userId) ? 'online' : 'offline'),
    // Re-evaluate who may see this account after a privacy preference changed.
    refreshPresence: (userId) => presence.refreshQuiet(userId),
    issueTicket: tickets.issue,
    disconnectUser: registry.disconnectUser,
    evictUserFromServer: rooms.evictUserFromServer,
    invalidateMembers: rooms.invalidateMembers,
  };
}

module.exports = createGateway;
