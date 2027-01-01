// Trycord server (optional self-hosting backend): resource API + WebSocket
// gateway + static web client.
// Run:  copy .env.example to .env, configure, then npm install && npm start.
//
// Boot: validate env -> connect database -> apply schema -> listen.
//   HTTP -> route (validate + authorize) -> service -> database
//
// The environment file is `.env` next to this one by default. DOTENV_CONFIG_PATH
// moves it, which is what a deployment that keeps its configuration somewhere
// else wants, and what a verification run uses to be sure it is measuring the
// instance it started rather than the one the machine happens to be serving.
if (require.main === module) {
  const { checkDependencies, formatFailure } = require('./dependency-preflight');
  const preflight = checkDependencies();
  if (!preflight.ok) {
    console.error(formatFailure(preflight));
    process.exit(1);
  }
}
require('dotenv').config(process.env.DOTENV_CONFIG_PATH
  ? { path: process.env.DOTENV_CONFIG_PATH, quiet: true }
  : { quiet: true });
const express = require('express');
const http = require('http');
const path = require('path');
const fs = require('fs');
const cors = require('cors');
const db = require('./db');
const createGateway = require('./ws');
const serveClient = require('./serve-client');
const { environmentAppMount, normalizeAppMount, requestAppMount } = require('./app-mount');
const { corsOptions, corsDelegate, originCovers, DESKTOP_ORIGIN } = require('./origins');
const inviteRoutes = require('./routes/invites');
const enforcement = require('./services/enforcement');
const pages = require('./services/pages');
const features = require('./features');
const settings = require('./services/settings');
const jobs = require('./services/jobs');
const continuum = require('./services/continuum');
const retention = require('./services/retention');
const searchIndex = require('./services/search-index');
const { createShutdown, maintenance, timeoutMs, RETRY_AFTER_SECONDS } = require('./shutdown');
const { createRestartController, inspectSupervisor, supervisorPolicy, SETTING: RESTART_SETTING, RESTART_EXIT } = require('./services/runtime-restart');
const { sendErrorDocument, wantsErrorDocument } = require('./http-error-page');
const { VERSION, API_VERSION, PROTOCOL_VERSION } = require('./version');

// Where the shared pieces live. The security-headers policy and the origin
// reducers are defined in their named modules - headers.js and
// serve-client.js - because the frontend server of a split deployment has to
// run the same code rather than a copy nobody diffed. The pointers here keep
// the call sites below readable; the ones that read like globals are the
// module locals, and every definition is one require away.
const headers = require('./headers');
const originOf = serveClient.originOf;
const cspOriginOf = headers.cspOriginOf;

// What a first start falls back to, before the configuration centre has been read.
//
// The listener and the mount are not decided here. They are decided after the
// store loads, because they are settings like any other - an administrator changes
// them in the dashboard, and the change takes effect at the next start. These are
// the environment's seed values, which is what the dashboard shows before anything
// is saved and what an instance with no saved value uses.
const ENV_PORT = parseInt(process.env.PORT || '9971', 10);
const ENV_APP_MOUNT = environmentAppMount();
const ENV_HOST_TYPE = String(process.env.SERVER_HOST_TYPE || '').trim().toLowerCase();
const isLoopbackHost = (h) => h === '127.0.0.1' || h === '::1' || h === '[::1]' || h === 'localhost' || /^127\./.test(h);

function instanceConfig() {
  const publicUrl = (process.env.TRYCORD_PUBLIC_URL || '').trim();
  const globalUrl = (process.env.GLOBAL_TRYCORD_URL || '').trim();
  return {
    instanceId: (process.env.TRYCORD_INSTANCE_ID || 'local').trim() || 'local',
    name: (process.env.TRYCORD_NAME || 'Trycord').trim() || 'Trycord',
    publicUrl,
    globalUrl,
    clientOrigins: String(process.env.CLIENT_ORIGIN || '')
      .split(',')
      .map((s) => s.trim().replace(/\/+$/, ''))
      .filter(Boolean),
    // The origins the instance is itself published at.
    //
    // A request from the instance's own site carries that site's origin, and
    // it arrived on that origin, so there is no cross-origin question to ask
    // about it. The instance answers these whatever the allowlist says, and
    // says so at boot, so an operator does not add the instance's own address
    // to the allowlist to quieten a warning about the instance's own address.
    ownOrigins: [publicUrl, globalUrl]
      .map((url) => {
        try { return url ? new URL(url).origin : null; } catch { return null; }
      })
      .filter(Boolean),
  };
}

// CORS: explicit allowlist when CLIENT_ORIGIN is set; otherwise a restricted
// dev profile (same-origin/non-browser requests, localhost, file://).
// Never unrestricted cors() in production.
// Does a configured CLIENT_ORIGIN entry cover a request origin?
//
// Exact string equality is the whole rule, which is why this exists at all:
// the documented configuration has always been
//   CLIENT_ORIGIN=https://trycord.dev,http://*.trycord.dev
// but with `clientOrigins.includes(origin)` the wildcard entry was compared
// LITERALLY, so no subdomain ever matched and CORS was silently broken for
// every self-hosted subdomain. Verified: with that exact value,
// `http://beta.trycord.dev` received no Access-Control-Allow-Origin header.
//
// Only a single leading "*." label is treated as a wildcard, and only for
// http(s). Everything else - including the desktop app's custom scheme, e.g.
// "trycord://app" - is matched exactly, so a non-web origin still has to be
// listed deliberately. A bare "*" is never accepted: it would be equivalent to
// Access-Control-Allow-Origin: *.
// Tells an operator the guided setup exists, if they asked to be told.
//
// Off by default: a fresh install that logs a wall of notices at you is not
// helpful, and an operator who has already configured everything does not need
// to be offered a wizard. With it on, one line at boot pointing at where to run
// it is the whole feature.
function announceQuickSetup(mount) {
  const settings = require('./services/settings');
  if (!settings.get('instance.quickSetup')) return;
  const essentials = require('./services/quick-setup').essentials();
  const todo = essentials.filter((e) => !e.done);
  if (!todo.length) {
    console.log('[quick setup] nothing to do. Every essential setting is already set.');
    return;
  }
  console.log('[quick setup] ' + todo.length + ' setting(s) still need a value:');
  todo.forEach((e) => console.log('             ' + e.label + ' (' + e.key + ')'));
  console.log('             run it at ' + quickSetupUrl(mount));
}

// Where the setup lives. The app is mounted under a prefix on some deployments,
// so the link has to be the mounted one rather than a hardcoded path.
function quickSetupUrl(mount) {
  const base = (process.env.TRYCORD_PUBLIC_URL || '').replace(/\/+$/, '');
  return base + (mount || '') + '/admin/settings';
}

// The listener and the mount, read after the configuration centre so a value saved
// in the dashboard is the one in force. The environment seeds them, which is what
// an instance with nothing saved uses and what the dashboard shows as the starting
// point. All three are restart-required: a process cannot rebind a listening socket
// or move its own asset paths while it is running.
function resolveListenSettings() {
  const loaded = settings.isLoaded();
  const port = settings.isLoaded() ? settings.get('server.port') : ENV_PORT;
  const hostType = String((settings.isLoaded() ? settings.get('server.hostType') : ENV_HOST_TYPE) || '').trim().toLowerCase();
  if (hostType && hostType !== 'express' && hostType !== 'nginx') {
    throw new Error('Invalid host type "' + hostType + '". Expected "express" or "nginx".');
  }
  const nginx = hostType === 'nginx';
  const savedHost = String((settings.isLoaded() ? settings.get('server.host') : '') || '').trim();
  // In nginx mode the public listener is nginx, so Express binds loopback unless
  // the deployment explicitly requires another interface. In express mode the
  // server is the public listener, so it binds every interface by default.
  const host = savedHost || (nginx ? '127.0.0.1' : '0.0.0.0');
  const mount = normalizeAppMount(loaded ? settings.get('app.mount') : ENV_APP_MOUNT);
  return { port, host, hostType, nginx, mount };
}

// Say the topology at boot, once. Reads the resolved listener rather than the
// environment, so it describes the configuration actually in force.
function reportListen(listen, inst) {
  console.log('[info] host type: ' + (listen.nginx
    ? 'nginx (reverse proxy in front of :' + listen.port + ')'
    : 'express (direct)'));
  if (listen.nginx) {
    if (inst.publicUrl) {
      try {
        const pub = new URL(inst.publicUrl);
        if (pub.port) {
          console.warn('[warn] nginx mode: TRYCORD_PUBLIC_URL includes a port. The public origin should be the bare site URL (e.g. https://trycord.dev), not an upstream port.');
        }
        if (inst.clientOrigins.length && !inst.clientOrigins.includes(pub.origin)) {
          // The public origin is answered whether or not it is in the
          // allowlist, so this is not a fault. It is worth saying, because an
          // operator who serves the client from a *different* address than
          // the public URL has to put that address in the allowlist.
          console.log('[info] nginx mode: the public origin (' + pub.origin + ') is answered automatically. Any other address that serves the client has to be in CLIENT_ORIGIN.');
        }
      } catch { /* publicUrl invalid; other paths handle it */ }
    }
    if (listen.host && !isLoopbackHost(listen.host)) {
      console.warn('[warn] nginx mode: the bind address ' + listen.host + ' is not loopback. The public listener is nginx, so keep Trycord on 127.0.0.1 unless the deployment explicitly requires another interface.');
    }
    if (String(process.env.TRUST_PROXY || '').trim() !== '1') {
      console.warn('[warn] nginx mode: TRUST_PROXY=1 is not set. Client IPs and HTTPS detection will be wrong behind the proxy. Set it only when a proxy on the same host (nginx) is actually in front of Express.');
    }
  } else if (inst.publicUrl) {
    try {
      const u = new URL(inst.publicUrl);
      if (u.port && String(parseInt(u.port, 10)) !== String(listen.port)) {
        console.warn('[warn] express mode: the public URL port ' + u.port + ' differs from the listening port ' + listen.port + ', so public links may not reach this listener as configured.');
      }
    } catch { /* publicUrl invalid; other paths handle it */ }
  }
}

async function boot(options = {}) {
  // The signing secret is the one value that cannot come from the configuration
  // store: it is the key the store's encrypted values are derived from. An
  // instance that has none gets one generated on the spot and kept, so nobody
  // has to invent one before they can start. A deployment that sets JWT_SECRET
  // keeps using that.
  const { secret, secretOrigin, secretFilePath } = require('./clock');
  const secretFrom = secretOrigin();
  secret();
  console.log(secretFrom === 'environment'
    ? '[info] signing secret: JWT_SECRET'
    : '[info] signing secret: ' + secretFilePath());
  const inst = instanceConfig();

  // The dashboard mode and the deployment role are both resolved before
  // anything is opened, because an unusable value has to stop the boot
  // rather than be discovered on the first request. Both are deployment
  // facts: the separate dashboard service and the frontend server of a split
  // deployment have no database of their own, so neither of the two values
  // can come from a store, and two processes that are not allowed to
  // disagree must each read their own fact from their own environment.
  require('./dashboard/mode').currentMode();
  const deploymentRole = require('./deployment-role').currentBackendRole();
  console.log('[info] deployment role: ' + deploymentRole + (deploymentRole === 'unified'
    ? ' - one server for the API, the gateway, the jobs, the web client and the site.'
    : ' - the API, the gateway and the jobs are served here. No web client and no site: '
      + 'point the frontend server\u2019s TRYCORD_API_URL at this origin and list its '
      + 'address in CLIENT_ORIGIN.'));

  // The desktop app cannot be inferred the way a browser origin can: it is a
  // custom scheme, so it has to be allowlisted explicitly, and a backend that
  // omits it answers every desktop request with a headerless 200 that the
  // browser reports as an opaque network/CORS error. That is indistinguishable
  // from a dead host at the client, which is why it survives to a bug report
  // instead of being caught here. Say it at boot, once, for every deployment.
  if (inst.clientOrigins.length && !inst.clientOrigins.some((p) => originCovers(p, DESKTOP_ORIGIN))) {
    console.warn(
      '[warn] CLIENT_ORIGIN does not include ' + DESKTOP_ORIGIN + '. The Trycord desktop app '
      + '(both the installer and the portable build) will NOT be able to reach this backend. '
      + 'Add it, e.g. CLIENT_ORIGIN=' + inst.clientOrigins.join(',') + ',' + DESKTOP_ORIGIN
    );
  }

  await db.connect();
  console.log(`[info] database connected (${db.dialect})`);

  // The configuration centre is read before the feature flags are validated, because a
  // flag's value comes from the store when the store has one: the precedence is
  // default < database < environment, and reading the environment first would let a
  // saved dashboard value be ignored.
  await settings.load();
  const runtimeConfig = jobs.configureRuntime();
  require('./services/cpu-executor').start(runtimeConfig.policy);
  // Reload, not load: features.current can have been built already by a module
  // that reached for it while the store was still loading, and that build would
  // answer from the environment for every catalogue-backed flag. Rebuilding
  // here re-reads every flag with the store in charge, which is the precedence
  // the whole configuration system promises.
  features.reload();
  // The federation identity is prepared unconditionally, not only when
  // Continuum is enabled: an administrator can switch federation on from the
  // console at runtime, and the process must already have a stable signing key
  // to trust or to be trusted. With a persisted key this is a read, not a
  // regeneration.
  continuum.setInstanceId(inst.instanceId);
  await continuum.loadPersistedKeys();
  // Resolved after the store, because the listener and the mount are settings: an
  // administrator changes them in the dashboard and the change takes effect at the
  // next start. This is where a saved value replaces the environment's seed.
  const listen = resolveListenSettings();
  // API-only deployments keep their old unmounted default. An explicitly
  // configured mount still applies to their separate dashboard redirect.
  if (deploymentRole === 'backend' && settings.source('app.mount') === 'default') listen.mount = '';
  // A caller that started the process deliberately - a verification instance on
  // an ephemeral port, a second instance on the same host - may say which port
  // to bind. The saved setting is the operator's choice and wins over nothing;
  // this override is above it because it comes from the person who started the
  // process, and it exists so two instances can run side by side without
  // editing a file.
  if (options.port) listen.port = Number(options.port);
  if (options.host) listen.host = String(options.host);
  reportListen(listen, inst);
  announceQuickSetup(listen.mount);

  const app = express();
  const server = http.createServer(app);
  const lifecycle = createShutdown(server, { timeout: timeoutMs(process.env.TRYCORD_SHUTDOWN_TIMEOUT_MS) });
  // The dashboard's deployment mode. In bundled mode this only reports the
  // mode; in separate mode it also stops this process serving the console's
  // document, and points that address at the dashboard service instead.
  require('./dashboard/mount').mountDashboard(app, {
    appMount: listen.mount,
    dashboardOrigin: String(process.env.DASHBOARD_URL || '').trim(),
  });

  // Proxy trust is deliberate and narrow: only a proxy on the loopback
  // interface (nginx on the same host, which fronts Cloudflare in the
  // documented production layout) may supply X-Forwarded-* headers. Arbitrary
  // clients can never spoof their remote address, so rate limiting and
  // HTTPS detection keep using the real client identity. Leave TRUST_PROXY
  // unset unless the deployment actually has such a proxy.
  if (String(process.env.TRUST_PROXY || '').trim() === '1') {
    app.set('trust proxy', 'loopback');
    console.log('[info] TRUST_PROXY=1: trusting X-Forwarded-* from loopback only');
  }
  // The delegate answers the same-origin question per request - "is this
  // origin the address the request arrived at?" - before falling back to the
  // configured policy. The instance listens on every interface, so a reader
  // on the same network reaches it by its LAN address, and refusing that
  // origin broke every write from that browser while the page itself loaded.
  app.use(cors(corsDelegate(corsOptions(inst.clientOrigins, inst.ownOrigins))));
  if (inst.ownOrigins.length) {
    console.log('[info] the instance answers its own origin: ' + inst.ownOrigins.join(', '));
  }
  if (inst.clientOrigins.length) {
    console.log('[info] CORS allowlist: ' + inst.clientOrigins.join(', '));
  } else {
    console.log('[info] CORS dev profile: same-origin + localhost + file:// only');
  }

  // Request IDs for correlating logs and error reports. Cheap, no PII.
  app.use((req, res, next) => {
    req.requestId = Math.random().toString(36).slice(2, 10);
    res.set('X-Request-Id', req.requestId);
    next();
  });

  // Security headers, from the shared policy module. The origins named in
  // the CSP are the configured ones - the configured API, its failover, the
  // instance's own addresses, the loopback pair, and whatever the operator
  // adds by name - and the policy explains itself there. A caller that asked
  // for no client still gets the headers: they harden every response this
  // server produces, API answers included.
  app.use(headers.securityHeaders({ inst }));

  // Keep the health contract reachable during the brief announcement
  // window. Reject new work before parsing payloads or entering any route.
  const healthPaths = new Set(['/health', '/ready', '/api/health']);
  app.use((req, res, next) => {
    if (lifecycle.isDraining() && !((req.method === 'GET' || req.method === 'HEAD') && healthPaths.has(req.path))) {
      if (wantsErrorDocument(req)) {
        res.set({ 'Retry-After': String(RETRY_AFTER_SECONDS), Connection: 'close' });
        return sendErrorDocument(req, res, 503);
      }
      return maintenance(res);
    }
    next();
  });
  app.use(express.json({ limit: '1mb' }));
  // Attachments are never mounted as a public static directory, whether they
  // live on local disk or in an object store: every read goes through the
  // authenticated /api/attachments/:id route (see routes/attachments.js).
  // Resolve the driver now so a bad STORAGE_DRIVER or a missing S3 credential
  // stops the server at boot instead of failing on someone's first upload.
  const storageDriver = require('./services/storage').init();
  console.log('[info] storage driver: ' + storageDriver.name);

  app.get('/health', (req, res) => res.json({ ok: true }));
  // Readiness: process alive AND database answering. Load balancers and
  // the desktop smoke test use this to know traffic is safe.
  app.get('/ready', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const unavailable = () => maintenance(res, { instanceId: inst.instanceId });
    if (lifecycle.isDraining()) return unavailable();
    try {
      await db.get('SELECT 1');
      if (lifecycle.isDraining()) return unavailable();
      res.json({ ok: true, instanceId: inst.instanceId });
    } catch {
      if (lifecycle.isDraining()) return unavailable();
      res.status(503).json({ ok: false });
    }
  });
  app.get('/api/health', async (req, res) => {
    // A cached healthy answer would mask a planned restart.
    res.set('Cache-Control', 'no-store');
    const fields = { instanceId: inst.instanceId, client: !!clientDir, version: VERSION };
    const unavailable = () => maintenance(res, fields);
    if (lifecycle.isDraining()) return unavailable();
    try {
      await db.get('SELECT 1');
      if (lifecycle.isDraining()) return unavailable();
      res.json({ ok: true, db: 'ok', ...fields });
    } catch {
      if (lifecycle.isDraining()) return unavailable();
      res.status(503).json({ ok: false, db: 'unreachable', ...fields });
    }
  });

  // Safe public instance metadata. Never secrets, paths, or credentials.
  //
  // The name, description and support link come from the configuration centre so a
  // change in the dashboard is what the public site and the sign-in screen read.
  app.get('/api/instance', (req, res) => {
    const mail = require('./auth/mail');
    const s = require('./services/settings');
    const features = require('./features');
    res.json({
      instanceId: inst.instanceId,
      // The build this server is running. The client's Updates page reads it,
      // and it comes from the one place the version is written down: the
      // package manifest, read through src/version.js.
      version: VERSION,
      name: s.isLoaded() ? s.get('instance.name') : inst.name,
      description: s.isLoaded() ? s.get('instance.description') : '',
      supportUrl: s.isLoaded() ? s.get('instance.supportUrl') : '',
      backendRole: s.isLoaded() ? s.get('instance.backendRole') : 'primary',
      globalSync: inst.globalUrl !== '',
      // The version a client checks before it commits to this instance. A client
      // that speaks an older protocol is told so here rather than discovering it
      // through a confusing failure later.
      apiVersion: API_VERSION,
      protocolVersion: PROTOCOL_VERSION,
      // What a reader is allowed to do here, and nothing more. These are the
      // capabilities a registration screen needs; they expose no operator
      // configuration, no internal address and no secret.
      registration: {
        enabled: !!features.current.registration,
        approvalRequired: !!features.current.registrationApproval,
        emailVerificationRequired: !!features.current.emailVerificationRequired,
      },
      features: {
        publicDiscovery: features.current.communityDiscovery,
        uploads: features.current.uploads,
        email: mail.mode() !== 'disabled' && mail.describe().ready,
      },
    });
  });

  // Runtime client configuration for browsers served by this server.
  // Only safe public keys; TRYCORD_API_URL wins, else the public URL (if set).
  // Lets a deployment pin the API origin without editing client files.
  app.get('/runtime-config.js', serveClient.runtimeConfigRoute({
    // The client treats this as an origin and appends /api/... to every request
    // itself, so a value carrying the path produces /api/api/users/me - a 404 the
    // client reads as "not signed in", which signs the reader out and looks like
    // a session problem rather than a configuration one. Operators reasonably
    // write the API path here, so it is dropped rather than obeyed.
    API_URL: serveClient.apiOriginOnly(headers.apiOrigin(inst)) || undefined,
    API_BACKUP_URL: headers.apiBackup() || undefined,
    instanceId: inst.instanceId || undefined,
    globalUrl: inst.globalUrl || undefined,
  }));

  // Public legal document versions (no auth): the client shows these exact
  // versions at registration and records acceptance against them.
  app.get('/api/legal', (req, res) => {
    const legal = require('./legal');
    res.json({
      termsVersion: legal.TERMS_VERSION,
      privacyVersion: legal.PRIVACY_VERSION,
      updated: legal.LEGAL_UPDATED,
    });
  });

  // Static public sites read only the currently published body, never drafts
  // or revision history. The same renderer supplies self-hosted HTML.
  app.get('/api/pages/published/:route', require('./middleware/ratelimit')({ windowMs: 60000, max: 120, key: 'published-pages' }), async (req, res) => {
    const pages = require('./services/pages');
    if (!pages.EDITABLE_ROUTES.includes(req.params.route)) return require('./errors').fail(res, 'NOT_FOUND', 'page not found');
    const html = await pages.publishedHtml(req.params.route);
    res.set('Cache-Control', 'no-store').json({ html });
  });

  app.use('/api/auth', require('./routes/auth'));
  app.use('/api/users', require('./routes/users'));
  app.use('/api/servers/:serverId/template', require('./routes/communityTemplates').ownerRoutes);
  app.use('/api/music', require('./routes/music'));
  app.use('/api/servers/:serverId/channels', require('./routes/channels'));
  app.use('/api/servers/:serverId/categories', require('./routes/categories'));
  app.use('/api/servers/:serverId/roles', require('./routes/roles'));
  app.use('/api/servers/:serverId/emojis', require('./routes/emojis'));
  app.use('/api/servers/:serverId/invites', inviteRoutes.managed);
  app.use('/api/servers/:serverId/communityMemory', require('./routes/communityMemory'));
  // The notes a community's moderators keep about the people in it.
  app.use('/api/servers/:serverId/notes', require('./routes/memberNotes'));
  // Reports, cases, warnings, appeals and moderation history for one
  // community. Mounted separately so every read carries its server scope.
  app.use('/api/servers/:serverId/moderation', require('./routes/serverModeration'));
  // Community onboarding: the welcome, the rules, the questions, and the
  // answers a member gives.
  app.use('/api/servers/:serverId/onboarding', require('./routes/communityOnboarding'));
  app.use('/api/channels/:channelId/messages', require('./routes/messages'));
  // Forums. A forum is a channel of type 'forum': its root messages are
  // topics, its replies are the discussion under each, and the thread model
  // is the thread model. Mounted under the channel prefix so it shares the
  // one access chain.
  app.use('/api/channels/:channelId', require('./routes/forums'));
  app.use('/api', require('./routes/attachments'));
  app.use('/api/servers', require('./routes/servers'));
  // Scoped community extensions: webhooks, bot applications, analytics. Mounted
  // under the same prefix as the community routes so they inherit the one
  // access chain rather than introducing a second.
  app.use('/api/servers/:serverId', require('./routes/integrations'));
  // The collaboration workspace: spaces, community documents, boards, events
  // and polls. Mounted under the community prefix so it shares the one access
  // chain - resolveServer, requireMember, requirePerm - rather than inventing
  // a second notion of who may see what.
  app.use('/api/servers/:serverId', require('./routes/workspace'));
  app.use('/api/invites', require('./routes/inviteSocial'));
  app.use('/api/invites', inviteRoutes.byCode);
  app.use('/api/community-templates', require('./routes/communityTemplates').publicRoutes);
  app.use('/api/discover', require('./routes/discover'));
  // The public instance listing. Separate from community discovery: this one
  // is about instances, not about the communities inside one.
  app.use('/api/discovery', require('./routes/discovery'));
  app.use('/api/activity', require('./routes/activity'));
  // Private release artifacts must live outside every public static tree.
  // Never point TRYCORD_CLIENT_DIR (public) at this directory.
  const playtestPath = String(process.env.TRYCORD_SCRAPLINE_DIR || '').trim();
  if (playtestPath && deploymentRole === 'unified') {
    const playtestDir = fs.realpathSync(playtestPath);
    const candidates = [
      path.resolve(__dirname, '../../frontend'),
      path.resolve(__dirname, '../../public'),
      path.resolve(__dirname, '../../dist'),
      path.resolve(__dirname, './public'),
      path.resolve(__dirname, '../public'),
      path.resolve(__dirname, '../../frontend/portal'),
      path.resolve(__dirname, '../dist'),
    ];
    const configuredClient = String(process.env.TRYCORD_CLIENT_DIR || '').trim();
    if (configuredClient) candidates.push(path.resolve(__dirname, '..', configuredClient));
    const within = (dir, root) => {
      const rel = path.relative(root, dir);
      return rel === '' || (rel !== '..' && !rel.startsWith('..' + path.sep) && !path.isAbsolute(rel));
    };
    if (!path.isAbsolute(playtestPath) || candidates.some(candidate =>
      [candidate, fs.existsSync(candidate) ? fs.realpathSync(candidate) : candidate].some(root =>
        within(playtestDir, root) || within(root, playtestDir)))) {
      throw new Error('TRYCORD_SCRAPLINE_DIR must be an absolute path separate from all public static trees');
    }
    const playtest = require('./routes/scraplinePlaytest').create({
      dir: playtestDir, db, auth: require('./middleware/auth'),
      admin: require('./middleware/adminGuard'), platformRoles: require('./services/platformRoles'),
    });
    app.use('/api/playtest/scrapline', playtest.api);
    app.use(playtest.mount, playtest.files);
  }

  // The beta bundle is separate from all public static trees. Its HTML and every
  // generated asset require the exact owner account and a fresh authenticated session.
  {
    const betaRoot = path.resolve(__dirname, '../private/game-beta');
    const configuredRoot = String(process.env.TRYCORD_CLIENT_DIR || '').trim();
    if (configuredRoot && fs.existsSync(betaRoot)) {
      const clientRoot = path.resolve(__dirname, '..', configuredRoot);
      const relative = path.relative(fs.existsSync(clientRoot) ? fs.realpathSync(clientRoot) : clientRoot, fs.realpathSync(betaRoot));
      if (!relative || (!relative.startsWith('..' + path.sep) && relative !== '..' && !path.isAbsolute(relative))) throw new Error('Games beta must remain outside the public client tree');
    }
    const beta = require('./routes/gamesBeta').create({
      dir: fs.existsSync(betaRoot) ? betaRoot : null, db,
      auth: require('./middleware/auth'), platformRoles: require('./services/platformRoles'),
    });
    app.use('/api/game-beta', beta.api);
    app.use(beta.mount, beta.files);
  }

  app.use('/api/dms', require('./routes/dms'));
  // The versioned developer surface: /api/v1. A contracted subset, generated
  // from the same definitions the OpenAPI document is generated from, so a
  // route cannot exist without being documented. The unversioned routes
  // underneath are untouched - a client written against them keeps working.
  app.use('/api/v1', require('./routes/developer'));
  app.use('/api/bot-installs', require('./routes/botInstalls'));
  app.use('/api/bot-applications', require('./routes/independentBotApplications'));
  app.use('/api/extensions', require('./routes/extensions'));
  // End-to-end encryption: devices, prekey bundles, sessions, conversation
  // keys, encrypted attachments and recovery. Mounted with the other API
  // routes so it shares the one authentication chain; every route in it is
  // authenticated and rate limited.
  app.use('/api/e2ee', require('./routes/e2ee'));
  // Token-authenticated, not session-authenticated - see the file's header.
  app.use('/api/bot', require('./routes/bot'));
  app.use('/api/friends', require('./routes/friends'));
  app.use('/api/notifications', require('./routes/notifications'));
  app.use('/api/search', require('./routes/search'));
  app.use('/api/reports', require('./routes/reports'));
  app.use('/api/appeals', require('./routes/appeals'));
  app.use('/api/support', require('./routes/support'));
  app.use('/api/account', require('./routes/accountDeletion'));
  // Diagnostics has its own stricter platform-admin guard and separate rate
  // buckets; live graph reads must not spend the general admin budget.
  app.use('/api/admin/host-files', require('./routes/host-files'));
  app.use('/api/admin/smp-backups', require('./routes/smp-backups'));
  app.use('/api/admin/smp-plugins', require('./routes/smp-service').admin);
  app.use('/api/smp-service', require('./routes/smp-service').service);
  app.use('/api/admin/diagnostics', require('./routes/diagnostics'));
  app.use('/api/admin', require('./routes/admin'));
  // The provider catalogue: what each subsystem can be configured to use, which
  // one is in force, and why the others are not. The console renders this and
  // nothing else, so a provider cannot be offered that a service would refuse.
  app.use('/api/admin/providers', require('./routes/providers'));
  app.use('/api/admin/pages', require('./routes/adminPages'));
  // The voice console's own settings, before the general settings route: the
  // voice settings are changed here and nowhere else, and the general route
  // refuses them. It is mounted first so that nothing else can answer for it.
  app.use('/api/admin/voice/settings', require('./routes/voiceSettings'));
  app.use('/api/admin/settings', require('./routes/settings'));
  app.use('/api/admin/database', require('./routes/database'));
  app.use('/api/admin/mail', require('./routes/mail'));
  app.use('/api/admin/credentials', require('./routes/credentials'));
  app.use(require('./routes/continuum'));
  // Test hooks for automated suites (email verification without an inbox).
  // Strictly opt-in: unmounted in every other boot, where the paths 404.
  if (process.env.ALLOW_TEST_HOOKS === 'true') {
    app.use('/api/test', require('./routes/test'));
    console.warn('[warn] ALLOW_TEST_HOOKS is enabled: test endpoints are mounted (never do this in production)');
  }

  // Back-compat alias for older clients.
  app.get('/api/me', require('./middleware/auth'), async (req, res, next) => {
    try {
      const row = await db.get(
        'SELECT id, username, display_name AS displayName, created_at AS createdAt FROM users WHERE id = ?',
        [req.user.id]
      );
      if (!row) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'User not found' } });
      res.json(row);
    } catch (e) { next(e); }
  });

  // The public website owns the origin root, so it is mounted first: Express is
  // first-match-wins, and the client's own "/" would otherwise answer and the
  // landing page would be unreachable. "Open the app" goes to /app/, which is where
  // the client is served from.
  //
  // clientDir is not known yet here and the public site does not need it: it falls
  // back to its own directory for the favicon.
  //
  // A caller that asked for no public site gets an origin root that the client
  // answers, which is the shape an API-only instance wants.
  //
  // The backend role forces both off no matter what a caller asked for. The
  // role is the deployment's own statement - "no client documents are served
  // from this origin" - and the options are the caller's convenience for
  // partial boots in tests and verification runs; a process told by its
  // deployment that it is the API server must not serve an HTML document, so
  // the role is not something a caller can switch back on.
  let clientDir = null;
  const publicDir = options.publicSite === false || deploymentRole === 'backend' ? null
    : serveClient.mountPublicSite(app, {
      serverDir: __dirname,
      clientDir: null,
      authClient: () => clientDir,
      appMount: listen.mount,
      pages,
      originOf,
    });

  clientDir = options.client === false || deploymentRole === 'backend' ? null
    : serveClient.mountClient(app, {
      serverDir: __dirname,
      appMount: listen.mount,
      originOf,
      cspOriginOf,
    });

  // Only an installation without the modern client needs the legacy portal.
  if (!clientDir && options.client !== false && deploymentRole !== 'backend') {
    serveClient.mountPortal(app, {
      serverDir: __dirname,
      originOf,
      cspOriginOf,
    });
  }


  const gateway = createGateway(server);
  const { broadcast, broadcastDm, sendToUser, isOnline, getPresence, announcePresence, refreshPresence, issueTicket, disconnectUser, broadcastServer, evictUserFromServer, invalidateMembers } = gateway;
  require('./routes/auth').setTicketIssuer(issueTicket);
  require('./routes/auth').setGateway({ disconnectUser });
  // Voice mesh (in-house, peer-to-peer real-time) uses the realtime gateway to
  // relay SDP offers/answers and ICE candidates directly between peers.
  global.voiceRelayBridge = { sendToUser };
  require('./routes/messages').setGateway({ broadcast, sendToUser });
  require('./routes/channels').setGateway({ broadcast });
  // Account-scoped settings that did not previously have a home: privacy
  // preferences, blocking, notification preferences and wellbeing. One mount so
  // the Privacy and Notification summaries load in a single round trip.
  app.use('/api/me', require('./routes/privacy'));
  app.use('/api/me', require('./routes/export'));
  // The reader's own working material: the message templates they reuse and
  // the collections they save things into. It goes with the account.
  app.use('/api/personal', require('./routes/personal'));
  // The devices this instance may reach a reader on. Mounted under /api/me
  // because a device registration belongs to the account that made it.
  app.use('/api/me/push-devices', require('./routes/push'));
  // The locales this instance offers, and the packs that provide them. The
  // list is readable without a session so a sign-in page can say which
  // language it is in; everything that changes anything needs one.
  app.use('/api/localisation', require('./routes/localisation'));
  // Theme packages: a declarative set of tokens, versioned, validated on
  // import and never able to carry a script.
  app.use('/api/themes', require('./routes/themes'));
  // The operational incident timeline. Public, because a reader should be able
  // to see when something was broken; written only by an administrator.
  app.use('/api/incidents', require('./routes/incidents'));
  // A report about activity on another instance. It carries the reference and
  // the reason, never the content.
  app.use('/api/federation-reports', require('./routes/federation-reports'));
  app.use('/api/mutes', require('./routes/mutes'));
  app.use('/api/voice', require('./routes/voice'));
  // The ticket that opens the voice process's own page on the loopback. It is
  // not behind the admin gate: the ticket is the proof, and the voice
  // process has no session to present.
  app.use('/api/voice-local-ticket', require('./routes/voiceLocalTicket'));
  // Instance-wide announcement banners (per-deployment, not global).
  app.use('/api/announcements', require('./routes/announcements'));
  require('./routes/dms').setGateway({ broadcastDm, sendToUser, isOnline, getPresence });
  require('./routes/friends').setGateway({ sendToUser, getPresence });
  inviteRoutes.setGateway({ getPresence });
  require('./routes/users').setGateway({ getPresence, announcePresence });
  require('./routes/privacy').setGateway({ refreshPresence });
  require('./routes/admin').setGateway({ disconnectUser });
  require('./services/events').setGateway({
    broadcast: broadcastServer, broadcastChannel: broadcast,
    sendToUser, evict: evictUserFromServer,
    // The membership cache behind the server room has to drop on member
    // writes, or a just-kicked member keeps receiving that community's
    // events until the cache expires.
    invalidate: invalidateMembers,
  });

  // Trust & Safety: bootstrap platform admins from ADMIN_USERNAMES before
  // the server accepts traffic. Idempotent, so re-runs promote any new names
  // and leave existing admins untouched.
  const bootstrapAdmins = (async () => {
    const names = String(process.env.ADMIN_USERNAMES || '')
      .split(',').map((s) => s.trim()).filter(Boolean);
    if (!names.length) {
      console.log('[info] ADMIN_USERNAMES not set, so no platform admins bootstrapped');
      return;
    }
    for (const username of names) {
      // Case-insensitive: usernames preserve case, operators do not.
      const u = await db.get('SELECT * FROM users WHERE lower(username) = lower(?)', [username]);
      if (!u) { console.warn(`[warn] ADMIN_USERNAMES: no user "${username}" yet. It will be promoted automatically at registration/login`); continue; }
      await enforcement.ensureAdminUser(u.id);
      console.log(`[info] platform admin: ${username}`);
    }
  })();
  await bootstrapAdmins;

  // The first path segment of every application route. The shell is served for
  // these and nothing else, so an instance that also publishes a website keeps
  // its own clean URLs - those routes are mounted earlier and win.
  //
  // 'support' is deliberately absent: the public site owns /support, and since
  // its handler is registered first it takes the path regardless of what is
  // listed here. Claiming it would have been a lie. The in-app support view is
  // reached by navigation, which never asks the server for the document.
  // The application claims a prefix when a deep link on it has to survive a
  // refresh. Anything not listed is a document belonging to the public site and
  // falls through to it.
  //
  // 'support' is an application route: the router serves it and it renders inside
  // the shell. It was left out on the reasoning that the in-app support view is
  // only reached by navigation, which is true of the view and not of the URLs
  // pointing at it - so a bookmarked /support was a 404.
  //
  serveClient.mountSpaFallback(app, {
    clientDir,
    publicDir,
    appMount: listen.mount,
    mountOf: (reqPath) => requestAppMount(listen.mount, reqPath),
    inviteMetadata: require('./services/inviteSocial').metadata,
  });


  // An unmatched /api path is an API 404, and it answers in the same envelope
  // as every other API error. Without this it reached Express's default handler
  // and returned an HTML page: a client with a mistyped path got a document it
  // cannot parse, in a response with an HTML content type, from an API that
  // otherwise never does that. It also matters for the static shell, where a
  // JSON body is the only thing that tells a reader the request was an API call
  // that does not exist rather than a page that does.
  app.use('/api', (req, res, next) => {
    if (res.headersSent) return next();
    res.status(404).json({
      error: {
        code: 'NOT_FOUND',
        message: `No API route for ${req.method} ${req.path}`,
      },
    });
  });

  // On a backend-only deployment there is nothing behind any other path -
  // no website, no client shell, nothing HTML on the origin by design. But a
  // request that arrives here has still arrived, and it deserves an answer
  // rather than a refusal:
  //
  //   - a browser (it accepts HTML) gets a short, honest page in the brand's
  //     own language: what this origin is, where the client lives in a split
  //     deployment, and which paths hold the truth about the server's state.
  //     The status is 503 because "this path has nothing behind it" is a
  //     service answer, not a missing file, and Retry-After says when it may
  //     be worth looking again.
  //   - every other caller keeps the JSON envelope all the API paths use.
  //
  // Without the page, a proxy or a tunnel pointed at a backend that has not
  // brought up its frontend yet answers 502 - a fault that says "this origin
  // is dead", when the truth is "this origin is the API". A machine-readable
  // answer that never mentions tunnels or deployments would strand whoever
  // followed a link. The unified role is untouched: there the static mounts
  // and the site's 404 page have the final say, exactly as they always did.
  if (deploymentRole === 'backend') {
    const backendNotAClient = (req, res, next) => {
      if (res.headersSent) return next();
      const accepts = String(req.headers.accept || '');
      if (req.method === 'GET' && accepts.indexOf('text/html') !== -1) {
        res.status(503)
          .set({ 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Retry-After': '60' })
          .send([
            '<!doctype html>',
            '<html lang="en"><head><meta charset="utf-8">',
            '<meta name="viewport" content="width=device-width, initial-scale=1">',
            '<title>Trycord — this is the API</title>',
            '<style>',
            ':root { color-scheme: dark; }',
            'body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #17181c; color: #f4f4f5;',
            ' font-family: "Manrope", system-ui, -apple-system, "Segoe UI", sans-serif; }',
            'main { max-width: 34rem; padding: 3rem 1.5rem; }',
            '.kicker { display: inline-block; padding: .25rem .6rem; border: 1px solid rgba(255,77,36,.45); border-radius: 999px;',
            ' font-size: .72rem; letter-spacing: .12em; text-transform: uppercase; color: #ff4d24; }',
            'h1 { font-size: clamp(1.9rem, 6vw, 2.9rem); line-height: 1.1; margin: 1rem 0 .75rem; }',
            'p { color: #a1a1aa; line-height: 1.65; margin: .5rem 0; }',
            'code, a { color: #ff4d24; text-decoration: none; } a { text-decoration: underline; text-underline-offset: 3px; }',
            'footer { margin-top: 2rem; padding-top: 1rem; border-top: 1px solid rgba(255,255,255,.08);',
            ' font-size: .8rem; color: #71717a; display: flex; gap: 1.25rem; flex-wrap: wrap; }',
            '@media (prefers-reduced-motion: no-preference) { main { animation: arrive .5s ease both; }',
            ' @keyframes arrive { from { opacity: 0; transform: translateY(10px); } } }',
            '</style></head><body><main>',
            '<span class="kicker">Trycord · API</span>',
            '<h1>You found the backend.</h1>',
            '<p>This server speaks the API — /api/, the realtime gateway and the background',
            ' jobs. It does not serve web pages, so this address has nothing behind it.</p>',
            '<p>In a split deployment the web client and the public site live on the frontend',
            ' server. If you expected the app here, start that process with',
            ' <code>npm run start:frontend</code>, or point this address at it.</p>',
            '<footer><span>Server status: <a href="/health">/health</a></span>',
            '<span>Readiness: <a href="/ready">/ready</a></span>',
            '<span>API: <a href="/api/v1">/api/v1</a></span></footer>',
            '</main></body></html>',
          ].join('\n'));
        return;
      }
      res.status(404).json({
        error: {
          code: 'NOT_FOUND',
          message: `No API route for ${req.method} ${req.path}`,
        },
      });
    };
    app.use(backendNotAClient);
  }

  // Consistent error envelope for anything that escapes routes.
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    if (require('./db/connection-pressure').isConnectionPressure(err)) {
      return require('./errors').serviceError(res, err);
    }
    const hint = Number(err && (err.statusCode || err.status));
    const status = Number.isInteger(hint) && hint >= 400 && hint <= 599 ? hint : 500;
    if (sendErrorDocument(req, res, status)) {
      if (status >= 500) console.error('[error]', err && err.message ? err.message : err);
      return;
    }
    // Client-side problems surface as proper 4xx (body-parser rejects with
    // 413/400 for oversized or malformed JSON). Everything else stays a
    // generic 500, never stack traces, queries, or internals.
    if (status >= 400 && status < 500) {
      const code = err && err.type === 'entity.too.large' ? 'PAYLOAD_TOO_LARGE'
        : err && err.type === 'entity.parse.failed' ? 'BAD_JSON'
        : 'BAD_REQUEST';
      const message = status === 413 ? 'request body too large'
        : status === 400 ? 'malformed request body'
        : 'bad request';
      console.warn('[warn] request rejected ' + status + ' (' + message + ')');
      return res.status(status).json({ error: { code, message } });
    }
    console.error('[error]', err && err.message ? err.message : err);
    res.status(500).json({ error: { code: 'INTERNAL', message: 'Internal error' } });
  });

  // Drop expired token revocations (uses JS time, portable across databases).
  const uploads = require('./services/uploads');
  const purge = async () => {
    try {
      await db.run('DELETE FROM revoked_tokens WHERE expires_at < ?', [new Date().toISOString()]);
      await db.run('DELETE FROM password_resets WHERE expires_at < ? OR used_at IS NOT NULL', [new Date().toISOString()]);
      await db.run('DELETE FROM email_verifications WHERE expires_at < ? OR used_at IS NOT NULL', [new Date().toISOString()]);
      await uploads.purgePending();
    } catch { /* shutting down */ }
  };
  const maintenanceWork = new Set();
  function periodically(task, ms) {
    const timer = setInterval(() => {
      if (lifecycle.isDraining()) return;
      const running = task();
      maintenanceWork.add(running);
      running.finally(() => maintenanceWork.delete(running));
    }, ms);
    timer.unref();
    lifecycle.onDrain(() => clearInterval(timer));
  }
  await purge();
  periodically(purge, 60 * 60 * 1000);
  // Optional history work is separate from required security cleanup.
  // Import the handler before the job pool starts even if paused.
  const embeds = require('./services/embeds');
  if (options.jobs !== false && jobs.backfillsEnabled()) {
    const historyBackfill=()=>embeds.backfill(runtimeConfig.policy.embedBackfillBatch).catch(()=>{});
    await historyBackfill();
    periodically(historyBackfill,runtimeConfig.policy.embedBackfillIntervalMs);
  }

  // Moderation expiry: suspensions, community bans, timeouts, warnings and
  // restrictions have end times. The enforcement checks treat an expired row
  // as inactive immediately; this pass moves the durable record and tells the
  // member. It runs on boot and every five minutes.
  if (options.jobs !== false) {
    const expiry = require('./services/moderationExpiry');
    const sweepExpired = () => expiry.sweep().catch((e) => {
      console.error('[moderation-expiry]', e && e.message ? e.message : e);
    });
    await sweepExpired();
    periodically(sweepExpired, 5 * 60 * 1000);
  }

  // Durable background jobs: bounded workers claim due jobs from the database,
  // retry with backoff, and never lose work on restart or crash.
  //
  // A caller that asked for no jobs gets none. The system is a background
  // service with its own lifecycle, and a verification instance that starts one
  // on every test file is a host running a dozen processes to prove that a
  // request handler works.
  if (options.jobs !== false) {
    const moderationMail = require('./services/moderation-mail');
    jobs.register(moderationMail.KIND, moderationMail.deliver, { concurrency: 2 });
    jobs.register('continuum_deliver', continuum.deliverEvent, {
      concurrency: 4,
      maxAttempts: 5,
      backoffMs: 1000,
    });
    jobs.register('continuum_inbound_process', continuum.processInboundEvent, {
      concurrency: 2,
      maxAttempts: 3,
      backoffMs: 1000,
    });
    // Housekeeping: expired sessions, revoked tokens, old notifications and
    // finished job rows. The first pass is queued at boot and each pass queues
    // the next, so the rhythm survives a restart.
    jobs.register('retention', retention.scheduled, {
      concurrency: 1,
      maxAttempts: 3,
      backoffMs: 60000,
    });
    // The search index, filled in for the messages that were written before it
    // existed. Each pass takes another slice and queues the next, so a large
    // backlog is worked through without one enormous transaction.
    jobs.register('search_backfill', searchIndex.backfillJob, {
      concurrency: 1,
      maxAttempts: 3,
      backoffMs: 60000,
    });
    // Collaboration workspace: an event's reminder, and a card's due date.
    // The services enqueue these into the jobs table, so the rows are durable
    // whether or not a worker is running - but without a handler the claim
    // fails, and a reminder that never arrives is worse than one that is late.
    jobs.register('workspace_event_reminder',
      require('./services/workspace/events').reminderJob, {
        concurrency: 2,
        maxAttempts: 3,
        backoffMs: 60000,
      });
    jobs.register('workspace_card_due_reminder',
      require('./services/workspace/boards').dueReminderJob, {
        concurrency: 2,
        maxAttempts: 3,
        backoffMs: 60000,
      });
    // The workflow scheduler. A tick runs the schedules that are due and
    // queues the next one, so a schedule survives a restart and two instances
    // cannot both run it: the run key's unique index makes the second one
    // resolve to the run that already happened rather than repeating it.
    const schedule = require('./services/workflows/schedule');
    jobs.register('workflow.schedule', schedule.handleScheduleTick, {
      concurrency: 1,
      maxAttempts: 3,
      backoffMs: 60000,
    });
    schedule.startScheduler();
    await jobs.start();
    await jobs.enqueue('retention', {}, { runAfterMs: 15000, maxAttempts: 3 }).catch(() => {});
    if (jobs.backfillsEnabled()) await jobs.enqueue('search_backfill', {}, { runAfterMs: 20000, maxAttempts: 3 }).catch(() => {});
  }

  // The sockets, the presence map and the rate-limit counters live in this
  // process. A second copy of the API would have its own copy of each, and a
  // message written by one would not reach a reader connected to the other.
  // The deployment runs one API process, with a standby for failover rather
  // than a second worker; this says so out loud, because a supervisor that
  // scales the process count by accident would otherwise look fine until a
  // message went missing.
  if (process.env.NODE_APP_INSTANCE !== undefined || process.env.PM2_INSTANCE_ID !== undefined) {
    console.log('[info] running under a process supervisor as one instance of this application.');
    console.log('[info] sockets, presence and rate limits belong to this process. Run one API process;');
    console.log('[info] a standby for failover is a separate deployment, not a second worker here.');
  }

  // The WebSocket gateway shares this HTTP server: same bind address, no second port.
  await new Promise((resolve, reject) => {
    server.on('error', reject);
    server.listen(listen.port, listen.host, () => {
      console.log(`Trycord server "${inst.instanceId}" listening on http://${listen.host}:${listen.port}`);
      if (inst.publicUrl) {
        console.log(`Web client available at ${inst.publicUrl}`);
      } else {
        const displayHost = listen.host === '0.0.0.0' ? 'localhost' : listen.host;
        console.log(`Web client available at http://${displayHost}:${listen.port}`);
      }
      resolve();
    });
  });

  const resourceMetrics = require('./services/runtime-metrics');
  resourceMetrics.start(runtimeConfig.policy);
  lifecycle.onDrain(() => resourceMetrics.stop());

  // Boot callers and the process entry point use exactly the same shutdown.
  const close = () => lifecycle.close({
    gateway,
    stopWork: async () => {
      const tasks = await Promise.allSettled([options.jobs === false ? null : jobs.stop(), ...maintenanceWork]);
      await require('./services/cpu-executor').stop();
      const failed = tasks.find(result => result.status === 'rejected');
      if (failed) throw failed.reason;
    },
    closeDatabase: () => {
      // Only remove this instance's bridge, not a later boot's bridge.
      if (global.voiceRelayBridge?.sendToUser === sendToUser) delete global.voiceRelayBridge;
      return db.close();
    },
  });

  // Imported boot() callers can never restart the host process. The CLI alone
  // passes an explicit supervised restart callback.
  app.locals.runtimeRestart = createRestartController({
    inspect: options.restart ? () => inspectSupervisor(__filename) : null,
    enabled: () => settings.source(RESTART_SETTING) === 'default' ? !!supervisorPolicy(process.env) : settings.get(RESTART_SETTING) === true,
    restart: options.restart,
    isDraining: lifecycle.isDraining,
  });

  // One bounded, local synthetic workload per authoritative API process.
  const runtimeStress = require('./services/runtime-stress').createStressController({
    draining: lifecycle.isDraining,
    busy: () => app.locals.runtimeRestart.status().pending,
  });
  app.locals.runtimeStress = runtimeStress;
  lifecycle.onDrain(() => runtimeStress.close());

  return {
    app,
    server,
    close,
    port: server.address() ? server.address().port : listen.port,
    host: listen.host,
    instanceId: inst.instanceId,
    version: VERSION,
  };
}

if (require.main === module) {
  let restartProcess;
  boot({ restart: () => restartProcess('ADMIN_RESTART', RESTART_EXIT) }).then(({ close }) => {
    let shuttingDown = false;
    const shutdown = async (signal, restartExit = null) => {
      if (shuttingDown) return;
      shuttingDown = true;
      console.log(`[info] ${signal}: draining connections…`);
      try {
        const clean = await close();
        if (clean) console.log('[info] shutdown complete');
        else console.error('[warn] shutdown deadline exceeded; unfinished operations may need review');
        process.exit(restartExit ?? (clean ? 0 : 1));
      } catch (error) {
        console.error('[error] shutdown failed: ' + error.message);
        process.exit(restartExit ?? 1);
      }
    };
    restartProcess = shutdown;
    process.on('SIGTERM', () => shutdown('SIGTERM'));
    process.on('SIGINT', () => shutdown('SIGINT'));
  }).catch((e) => {
    console.error('startup failed: ' + (e.message || e));
    process.exit(1);
  });
}

module.exports = { boot };
