'use strict';

const { randomBytes } = require('node:crypto');
const db = require('../../db');
const { now, uuid } = require('../../util');
const bots = require('../bots');
const memberships = require('../memberships');
const permissions = require('../permissions');
const { readScopes, DEFAULT_RATE_LIMIT } = require('../apiKeys');
const { pendingApproval } = require('../../auth/admission');

const TOKEN_PREFIX = 'trcd_app_';
const INSTALL_CODE = /^tcba_[A-Za-z0-9_-]{43}$/;
const POST_SCOPE = 'messages:write';
const SCOPES = [{ name: POST_SCOPE, description: 'Post and answer slash commands in ordinary text channels where this bot can send messages.' }];
const sharedLock = conn => conn.dialect === 'mysql' ? ' FOR UPDATE' : '';
const scopesOf = row => readScopes(row.scopes).filter(scope => scope === POST_SCOPE);
const installSelect = 'SELECT i.*, s.name AS server_name FROM independent_bot_installations i'
  + ' JOIN servers s ON s.id=i.target_server_id';

function refuse(code, message) { throw Object.assign(new Error(message), { code }); }
const notFound = () => refuse('NOT_FOUND', 'Application not found.');
const linkUnavailable = () => refuse('NOT_FOUND', 'This application install link is unavailable.');

function publicShape(row) {
  return { id: row.id, name: row.name, description: row.description || null };
}
function ownerShape(row) {
  return {
    ...publicShape(row),
    scopes: scopesOf(row),
    createdAt: row.created_at,
    installCode: row.install_code,
    installEnabled: Number(row.install_enabled) === 1,
  };
}
function installedShape(row) {
  return {
    id: row.id, applicationId: row.application_id, serverId: row.target_server_id,
    childApplicationId: row.child_app_id, serverName: row.server_name,
    scopes: scopesOf(row), installedAt: row.installed_at, revokedAt: row.revoked_at || null,
  };
}

async function manageableCommunity(target, user, conn) {
  if (!target || target.deleted_at || ['removed', 'suspended'].includes(target.enforcement_state)) return false;
  if (!await conn.get('SELECT 1 FROM server_members WHERE server_id=? AND user_id=?', [target.id, user])) return false;
  const grants = await permissions.effectivePermissionsFor(target.owner_id, user, target.id, conn);
  return grants.has('*') || grants.has('MANAGE_SERVER');
}
async function ownerActive(user, conn) {
  const account = await conn.get('SELECT is_bot,registration_pending,approved_at,enforcement_state,enforcement_expires_at FROM users WHERE id=?', [user]);
  if (!account || Number(account.is_bot) || pendingApproval(account) || account.enforcement_state === 'banned') return false;
  if (account.enforcement_state === 'suspended') {
    return !!account.enforcement_expires_at && Date.parse(account.enforcement_expires_at) < Date.now();
  }
  return true;
}
async function ownApp(id, user, conn = db) {
  const row = await conn.get('SELECT * FROM independent_bot_applications WHERE id=? AND owner_user_id=?', [id, user]);
  if (!row) notFound();
  return row;
}
const newToken = () => TOKEN_PREFIX + randomBytes(32).toString('base64url');

async function create(user, input) {
  const name = typeof input.name === 'string' ? input.name.trim() : '';
  const description = typeof input.description === 'string' ? input.description.trim() : null;
  if (!name || name.length > 64 || (input.description != null && typeof input.description !== 'string')
      || (description && description.length > 500)) {
    refuse('VALIDATION_ERROR', 'Choose a name of 1–64 characters and optional description up to 500 characters.');
  }
  const id = uuid();
  const token = newToken();
  const ts = now();
  const row = await db.transaction(async conn => {
    await conn.get('SELECT id FROM users WHERE id=?' + sharedLock(conn), [user]);
    const used = await conn.get('SELECT COUNT(*) AS n FROM independent_bot_applications WHERE owner_user_id=?', [user]);
    if (Number(used.n) >= 32) refuse('CONFLICT', 'You have reached the application limit for this account.');
    await conn.run('INSERT INTO independent_bot_applications'
      + ' (id,owner_user_id,name,description,scopes,token_hash,install_code,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?)',
    [id, user, name, description || null, JSON.stringify([POST_SCOPE]), bots.hashToken(token), 'tcba_' + randomBytes(32).toString('base64url'), ts, ts]);
    return ownApp(id, user, conn);
  });
  return { application: ownerShape(row), token };
}

async function list(user) {
  const rows = await db.all('SELECT * FROM independent_bot_applications WHERE owner_user_id=? ORDER BY created_at DESC,id', [user]);
  return { applications: rows.map(ownerShape) };
}
async function detail(user, id) {
  const application = ownerShape(await ownApp(id, user));
  const rows = await db.all(installSelect + ' WHERE i.application_id=? ORDER BY i.installed_at DESC,i.id LIMIT 100', [id]);
  return { application, installations: rows.map(installedShape) };
}
async function rotate(user, id) {
  const token = newToken();
  const row = await db.transaction(async conn => {
    await ownApp(id, user, conn);
    await conn.run('UPDATE independent_bot_applications SET token_hash=? WHERE id=? AND owner_user_id=?',
      [bots.hashToken(token), id, user]);
    return ownApp(id, user, conn);
  });
  return { application: ownerShape(row), token };
}
async function setInstallEnabled(user, id, enabled) {
  if (typeof enabled !== 'boolean') refuse('VALIDATION_ERROR', 'Choose whether new installations are enabled.');
  const row = await db.transaction(async conn => {
    await ownApp(id, user, conn);
    await conn.run('UPDATE independent_bot_applications SET install_enabled=?,updated_at=? WHERE id=? AND owner_user_id=? AND install_enabled<>?',
      [enabled ? 1 : 0, now(), id, user, enabled ? 1 : 0]);
    return ownApp(id, user, conn);
  });
  return { application: ownerShape(row) };
}

async function openLink(code, conn = db, lock = false) {
  if (typeof code !== 'string' || !INSTALL_CODE.test(code)) linkUnavailable();
  const row = await conn.get('SELECT * FROM independent_bot_applications WHERE install_code=? AND install_enabled=1'
    + (lock ? sharedLock(conn) : ''), [code]);
  if (!row || !await ownerActive(row.owner_user_id, conn) || !scopesOf(row).length) linkUnavailable();
  const revision = bots.hashToken(JSON.stringify([row.id, row.name, row.description, scopesOf(row), row.updated_at]));
  return { row, revision };
}

async function preview(user, code) {
  const { row, revision } = await openLink(code);
  const candidates = await db.all('SELECT s.id,s.name,s.owner_id,s.deleted_at,s.enforcement_state FROM server_members m'
    + ' JOIN servers s ON s.id=m.server_id WHERE m.user_id=? AND NOT EXISTS (SELECT 1 FROM independent_bot_installations i'
    + ' WHERE i.application_id=? AND i.target_server_id=s.id AND i.active_slot=1) ORDER BY s.name,s.id',
  [user, row.id]);
  const targets = [];
  for (const candidate of candidates) {
    if (await manageableCommunity(candidate, user, db)) targets.push({ id: candidate.id, name: candidate.name });
  }
  return { application: publicShape(row), scopes: SCOPES.filter(item => scopesOf(row).includes(item.name)), targets, revision };
}

async function install(user, code, input) {
  if (typeof input.serverId !== 'string' || !input.serverId || input.serverId.length > 64
      || typeof input.revision !== 'string' || !/^[a-f0-9]{64}$/.test(input.revision)) {
    refuse('VALIDATION_ERROR', 'Review the current grant and select one community.');
  }
  let installed;
  try {
    installed = await db.transaction(async conn => {
      const { row, revision } = await openLink(code, conn, true);
      if (revision !== input.revision) refuse('CONFLICT', 'The application changed. Review the current installation again.');
      const target = await conn.get('SELECT id,name,owner_id,deleted_at,enforcement_state FROM servers WHERE id=?', [input.serverId]);
      if (!await manageableCommunity(target, user, conn)) refuse('PERMISSION_DENIED', 'Choose a community you manage.');
      if (await conn.get('SELECT id FROM independent_bot_installations WHERE application_id=? AND target_server_id=? AND active_slot=1', [row.id, target.id])) {
        refuse('CONFLICT', 'This application is already installed in that community.');
      }
      const id = uuid();
      const bot = await bots.createApp({
        serverId: target.id, ownerUserId: row.owner_user_id, name: row.name, description: row.description, installationId: id,
      }, conn);
      // The generic bot builder emits an unused per-community token. No
      // independent install can obtain it or use the legacy credential routes.
      await conn.run('INSERT INTO independent_bot_installations'
        + ' (id,application_id,child_app_id,target_server_id,installed_by,scopes,installed_at,active_slot) VALUES (?,?,?,?,?,?,?,1)',
      [id, row.id, bot.id, target.id, user, JSON.stringify(scopesOf(row)), now()]);
      return conn.get(installSelect + ' WHERE i.id=?', [id]);
    });
  } catch (error) {
    if (['SQLITE_CONSTRAINT_UNIQUE', 'ER_DUP_ENTRY'].includes(error?.code)) {
      refuse('CONFLICT', 'The destination changed or already has this application. Review and try again.');
    }
    throw error;
  }
  memberships.afterJoin(installed.target_server_id);
  return { installation: installedShape(installed) };
}

async function remove(user, id) {
  const member = await db.transaction(async conn => {
    const row = await conn.get('SELECT i.*, a.owner_user_id FROM independent_bot_installations i'
      + ' JOIN independent_bot_applications a ON a.id=i.application_id WHERE i.id=?' + sharedLock(conn), [id]);
    if (!row) notFound();
    const target = await conn.get('SELECT id,owner_id,deleted_at,enforcement_state FROM servers WHERE id=?', [row.target_server_id]);
    if (row.owner_user_id !== user && !await manageableCommunity(target, user, conn)) notFound();
    if (!row.revoked_at) {
      const ts = now();
      await conn.run('UPDATE independent_bot_installations SET revoked_at=?,active_slot=NULL WHERE id=?', [ts, id]);
      await conn.run('UPDATE bot_applications SET status=?,updated_at=? WHERE id=?', ['disabled', ts, row.child_app_id]);
    }
    const child = await conn.get('SELECT bot_user_id FROM bot_applications WHERE id=?', [row.child_app_id]);
    return child?.bot_user_id ? { server: row.target_server_id, bot: child.bot_user_id } : null;
  });
  if (member) {
    await memberships.leave(member.server, member.bot).catch(error => {
      if (!['NOT_A_MEMBER','SERVER_NOT_FOUND'].includes(error?.code)) throw error;
    });
  }
  return { ok: true };
}

async function authenticateToken(token) {
  const row = await db.get('SELECT * FROM independent_bot_applications WHERE token_hash=?', [bots.hashToken(token)]);
  if (!row || !await ownerActive(row.owner_user_id, db)) return null;
  return {
    kind: 'bot', id: row.id, independentApplicationId: row.id,
    self: { ...publicShape(row), status: 'active', createdAt: row.created_at, updatedAt: row.updated_at },
    scopes: scopesOf(row), rateLimit: DEFAULT_RATE_LIMIT,
  };
}

async function bindRuntime(id, targetServerId) {
  const row = await db.get('SELECT i.id, i.scopes, a.scopes AS app_scopes, c.id AS child_id, u.id AS user_id'
    + ' FROM independent_bot_installations i'
    + ' JOIN independent_bot_applications a ON a.id=i.application_id'
    + ' JOIN bot_applications c ON c.id=i.child_app_id AND c.installation_id=i.id AND c.server_id=i.target_server_id'
    + ' JOIN users u ON u.id=c.bot_user_id AND u.is_bot=1'
    + ' JOIN server_members m ON m.server_id=i.target_server_id AND m.user_id=u.id'
    + ' WHERE i.application_id=? AND i.target_server_id=? AND i.active_slot=1 AND i.revoked_at IS NULL AND c.status=?',
  [id, targetServerId, 'active']);
  if (!row) return null;
  return {
    applicationId: row.child_id, installationId: row.id, userId: row.user_id,
    scopes: scopesOf(row).filter(scope => readScopes(row.app_scopes).includes(scope)),
  };
}

module.exports = { TOKEN_PREFIX, create, list, detail, rotate, setInstallEnabled, preview, install, remove, authenticateToken, bindRuntime, ownerActive };
