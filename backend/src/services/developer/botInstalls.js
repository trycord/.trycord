'use strict';

const crypto = require('node:crypto');
const db = require('../../db');
const { now, uuid } = require('../../util');
const bots = require('../bots');
const apiKeys = require('../apiKeys');
const memberships = require('../memberships');
const permissions = require('../permissions');

// No administrator, webhook, credential management, or gateway/event scopes.
// A bot cannot read or write channels an ordinary member cannot access.
const installScopes = [
  { name: 'profile:read', description: 'Read this bot credential and its own identity.' },
  { name: 'communities:read', description: 'Read basic information about the destination community.' },
  { name: 'channels:read', description: 'Read the channels this bot can see in the destination.' },
  { name: 'messages:read', description: 'Read recent messages in channels this bot can access.' },
  { name: 'messages:write', description: 'Post messages in the destination where this bot can send messages.' },
];
// Older backends reject bound links by shape rather than accidentally treating
// one as an unrestricted link when reading the same database during a rollout.
const BOUND_CODE_PREFIX = 'tcbi_';
const CODE = /^(?:tcbi_)?[A-Za-z0-9_-]{43}$/;
const ACTIVE = 'active';
const lock = (conn) => conn.dialect === 'mysql' ? ' FOR UPDATE' : '';
const hash = (value) => crypto.createHash('sha256').update(value).digest('hex');
const usable = (row) => row && !row.deleted_at && !['removed', 'suspended'].includes(row.enforcement_state);
const grantOf = (row) => apiKeys.readScopes(row.scopes).slice().sort();
function refuse(code, msg) { throw Object.assign(new Error(msg), { code }); }
const unavailable = () => refuse('NOT_FOUND', 'This bot invite is unavailable.');
function safeInvite(row) {
  return { id: row.id, scopes: grantOf(row), createdAt: row.created_at, expiresAt: row.expires_at, revokedAt: row.revoked_at || null,
    ...(row.target_server_id ? { targetServerId: row.target_server_id } : {}) };
}
function safeInstall(row) {
  return {
    id: row.id, applicationId: row.source_app_id, applicationName: row.application_name,
    childApplicationId: row.child_app_id, serverId: row.target_server_id, serverName: row.server_name,
    scopes: grantOf(row), installedAt: row.installed_at, revokedAt: row.revoked_at || null,
  };
}
async function credentialScopes(app, conn) {
  const credential = await conn.get('SELECT scopes FROM developer_api_keys WHERE bot_application_id = ? AND status = ?', [app, ACTIVE]);
  return credential ? grantOf(credential) : [];
}
async function community(serverId, conn) {
  return conn.get('SELECT id, name, owner_id, deleted_at, enforcement_state FROM servers WHERE id = ?', [serverId]);
}
async function canManage(user, target, conn) {
  if (!usable(target)) return false;
  if (!(await conn.get('SELECT 1 FROM server_members WHERE server_id = ? AND user_id = ?', [target.id, user]))) return false;
  const grants = await permissions.effectivePermissionsFor(target.owner_id, user, target.id, conn);
  return grants.has('*') || grants.has('MANAGE_SERVER');
}
async function sourceApp(appId, user, conn, active = true, locking = false) {
  const app = await conn.get('SELECT * FROM bot_applications WHERE id = ?' + (locking ? lock(conn) : ''), [appId]);
  if (!app || app.installation_id || app.owner_user_id !== user) refuse('NOT_FOUND', 'Application not found.');
  if (active && (app.status !== ACTIVE || !await canManage(user, await community(app.server_id, conn), conn))) {
    refuse('PERMISSION_DENIED', 'Only the application owner with permission to manage its active community can do that.');
  }
  return app;
}
async function listInvites(user, appId) {
  await sourceApp(appId, user, db, false);
  const grant = await credentialScopes(appId, db);
  const rows = await db.all('SELECT * FROM bot_install_links WHERE source_app_id = ? ORDER BY created_at DESC LIMIT 100', [appId]);
  return { invites: rows.map(safeInvite), scopes: installScopes.filter(scope => grant.includes(scope.name)) };
}
async function createInvite(user, appId, input) {
  const hours = input.expiresInHours;
  if (!Number.isInteger(hours) || hours < 1 || hours > 168) refuse('VALIDATION_ERROR', 'Choose an expiry of 1–168 hours.');
  if (!Array.isArray(input.scopes) || !input.scopes.length || input.scopes.length > installScopes.length
      || input.scopes.some(value => typeof value !== 'string' || !installScopes.some(scope => scope.name === value))) {
    refuse('VALIDATION_ERROR', 'Choose only the permissions offered for installed bots.');
  }
  const scopes = [...new Set(input.scopes)].sort();
  const targetServerId = input.targetServerId;
  if (targetServerId !== undefined && (typeof targetServerId !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(targetServerId))) {
    refuse('VALIDATION_ERROR', 'Enter a destination community ID, or omit it for an unrestricted link.');
  }
  // An opaque ID is enough to bind the link; never reveal existence or private
  // community metadata to the application publisher at link creation.
  const code = (targetServerId ? BOUND_CODE_PREFIX : '') + crypto.randomBytes(32).toString('base64url');
  const ts = now();
  const expiration = new Date(Date.parse(ts) + hours * 3600000).toISOString();
  const row = await db.transaction(async (t) => {
    const app = await sourceApp(appId, user, t, true, true);
    if (targetServerId === app.server_id) refuse('VALIDATION_ERROR', 'Choose a community other than the application’s own.');
    const grant = await credentialScopes(appId, t);
    if (!scopes.every(scope => grant.includes(scope))) refuse('VALIDATION_ERROR', 'The application does not currently have every requested permission.');
    const live = await t.get('SELECT COUNT(*) AS n FROM bot_install_links WHERE source_app_id = ? AND revoked_at IS NULL AND expires_at > ?', [appId, ts]);
    if (Number(live.n) >= 20) refuse('CONFLICT', 'Revoke an existing active link before creating another.');
    const id = uuid();
    await t.run('INSERT INTO bot_install_links (id,source_app_id,code_hash,scopes,created_at,expires_at,target_server_id) VALUES (?,?,?,?,?,?,?)',
      [id, appId, hash(code), JSON.stringify(scopes), ts, expiration, targetServerId ?? null]);
    return { id, scopes: JSON.stringify(scopes), created_at: ts, expires_at: expiration, target_server_id: targetServerId };
  });
  return { invite: safeInvite(row), code };
}
async function revokeInvite(user, appId, id) {
  await sourceApp(appId, user, db, false);
  const row = await db.get('SELECT id FROM bot_install_links WHERE id = ? AND source_app_id = ?', [id, appId]);
  if (!row) refuse('NOT_FOUND', 'Bot invite not found.');
  await db.run('UPDATE bot_install_links SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL', [now(), row.id]);
}
async function usableLink(code, conn = db, locking = false) {
  if (typeof code !== 'string' || !CODE.test(code)) unavailable();
  const link = await conn.get('SELECT * FROM bot_install_links WHERE code_hash = ?' + (locking ? lock(conn) : ''), [hash(code)]);
  if (!link || link.revoked_at || link.expires_at <= now()) unavailable();
  const bound = code.length > 43;
  if (bound !== Boolean(link.target_server_id)) unavailable();
  const app = await conn.get('SELECT * FROM bot_applications WHERE id = ?' + (locking ? lock(conn) : ''), [link.source_app_id]);
  if (!app || app.installation_id || app.status !== ACTIVE || !await canManage(app.owner_user_id, await community(app.server_id, conn), conn)) unavailable();
  const scopes = grantOf(link);
  const grant = await credentialScopes(app.id, conn);
  if (!scopes.length || !scopes.every(scope => installScopes.some(item => item.name === scope) && grant.includes(scope))) unavailable();
  const revision = hash(JSON.stringify([link.id, app.id, app.name, app.description, app.updated_at, scopes, ...(bound ? [link.target_server_id] : [])]));
  return { link, app, scopes, revision };
}
async function preview(user, code) {
  const { link, app, scopes, revision } = await usableLink(code);
  const rows = await db.all(
    'SELECT s.id,s.name,s.owner_id,s.deleted_at,s.enforcement_state FROM server_members m JOIN servers s ON s.id=m.server_id'
      + ' WHERE m.user_id=? AND s.id<>?' + (link.target_server_id ? ' AND s.id=?' : '')
      + ' AND NOT EXISTS (SELECT 1 FROM bot_installations i'
      + ' WHERE i.target_server_id=s.id AND i.source_app_id=? AND i.active_slot=1) ORDER BY s.name,s.id',
    [user, app.server_id, ...(link.target_server_id ? [link.target_server_id] : []), app.id]);
  const targets = [];
  for (const row of rows) {
    if (await canManage(user, row, db)) targets.push({ id: row.id, name: row.name });
  }
  return { application: { id: app.id, name: app.name, description: app.description || null }, scopes: installScopes.filter(scope => scopes.includes(scope.name)),
    targets, revision, expiresAt: link.expires_at, ...(link.target_server_id ? { destinationRestricted: true } : {}) };
}
const INSTALL_SELECT = 'SELECT i.*, s.name AS server_name, a.name AS application_name FROM bot_installations i'
  + ' JOIN servers s ON s.id=i.target_server_id JOIN bot_applications a ON a.id=i.source_app_id';
async function accept(user, code, body) {
  if (typeof body.serverId !== 'string' || !body.serverId || body.serverId.length > 64 || !/^[a-f0-9]{64}$/.test(body.revision || '')) {
    refuse('VALIDATION_ERROR', 'Choose one destination and review the current grant.');
  }
  let install;
  try {
    install = await db.transaction(async (t) => {
      const { link, app, scopes, revision } = await usableLink(code, t, true);
      if (revision !== body.revision) refuse('CONFLICT', 'The bot changed. Review the current application and permission grant.');
      if (link.target_server_id && body.serverId !== link.target_server_id) {
        refuse('PERMISSION_DENIED', 'This invite cannot be used in that community.');
      }
      const target = await community(body.serverId, t);
      if (!target || target.id === app.server_id || !await canManage(user, target, t)) {
        refuse('PERMISSION_DENIED', 'Choose a destination community you can manage.');
      }
      if (await t.get('SELECT id FROM bot_installations WHERE source_app_id=? AND target_server_id=? AND active_slot=1', [app.id, target.id])) {
        refuse('CONFLICT', 'This application is already installed in that community.');
      }
      const id = uuid();
      const child = await bots.createApp({ serverId: target.id, ownerUserId: app.owner_user_id, name: app.name,
        description: app.description, installationId: id }, t);
      // The secret born here is deliberately discarded. The installer cannot
      // obtain it; the developer may issue one only after this transaction.
      await apiKeys.create({ ownerUserId: app.owner_user_id, name: child.name, scopes, kind: 'bot',
        botApplicationId: child.id, communityId: target.id, withoutSecret: true, conn: t });
      await t.run('INSERT INTO bot_installations (id,source_app_id,child_app_id,target_server_id,installed_by,scopes,installed_at,active_slot)'
        + ' VALUES (?,?,?,?,?,?,?,1)', [id, app.id, child.id, target.id, user, JSON.stringify(scopes), now()]);
      return t.get(INSTALL_SELECT + ' WHERE i.id=?', [id]);
    });
  } catch (error) {
    if (['SQLITE_CONSTRAINT_UNIQUE', 'ER_DUP_ENTRY'].includes(error?.code)) refuse('CONFLICT', 'The destination changed or already has this application. Review and try again.');
    throw error;
  }
  memberships.afterJoin(install.target_server_id);
  return safeInstall(install);
}
async function listSource(user, appId) {
  await sourceApp(appId, user, db, false);
  return (await db.all(INSTALL_SELECT + ' WHERE i.source_app_id=? ORDER BY i.installed_at DESC LIMIT 100', [appId])).map(safeInstall);
}
async function listTarget(user, targetId) {
  if (!await canManage(user, await community(targetId, db), db)) refuse('PERMISSION_DENIED', 'You cannot manage this community’s installations.');
  return (await db.all(INSTALL_SELECT + ' WHERE i.target_server_id=? ORDER BY i.installed_at DESC LIMIT 100', [targetId])).map(safeInstall);
}

// Shared structural checks. Never recreate an installed identity or restore
// membership while resolving a credential.
async function liveChild(app, conn) {
  if (!app.installation_id || app.status !== ACTIVE || !app.bot_user_id) return null;
  const row = await conn.get('SELECT * FROM bot_installations WHERE id=? AND child_app_id=? AND target_server_id=? AND active_slot=1',
    [app.installation_id, app.id, app.server_id]);
  if (!row || row.revoked_at || !usable(await community(row.target_server_id, conn))) return null;
  const source = await conn.get('SELECT id,server_id,status,owner_user_id,installation_id FROM bot_applications WHERE id=?', [row.source_app_id]);
  if (!source || source.installation_id || source.status !== ACTIVE || source.owner_user_id !== app.owner_user_id
      || !await canManage(source.owner_user_id, await community(source.server_id, conn), conn)) return null;
  if (!(await conn.get('SELECT 1 FROM server_members m JOIN users u ON u.id=m.user_id AND u.is_bot=1 WHERE m.server_id=? AND m.user_id=?', [app.server_id, app.bot_user_id]))) return null;
  const scopes = grantOf(row);
  const grant = await credentialScopes(source.id, conn);
  if (!scopes.length || !scopes.every(scope => installScopes.some(item => item.name === scope))) return null;
  return { row, scopes, grant };
}

// Preserve the stricter existing per-install credential lifecycle.
async function activeChild(app, conn = db) {
  const match = await liveChild(app, conn);
  if (!match || !match.scopes.every(scope => match.grant.includes(scope))) return null;
  return { row: match.row, scopes: match.scopes };
}

// The source token never acts as its owner in a destination. We resolve only
// the approved installation for this exact source and canonical destination,
// then intersect durable consent with still-active source and child scopes.
async function runtimeInstallation(sourceId, targetServerId, conn = db) {
  const row = await conn.get('SELECT id,child_app_id FROM bot_installations'
    + ' WHERE source_app_id=? AND target_server_id=? AND active_slot=1 AND revoked_at IS NULL',
  [sourceId, targetServerId]);
  if (!row) return null;
  const child = await conn.get('SELECT * FROM bot_applications WHERE id=? AND server_id=? AND installation_id=?',
    [row.child_app_id, targetServerId, row.id]);
  if (!child) return null;
  const match = await liveChild(child, conn);
  if (!match || match.row.source_app_id !== sourceId) return null;
  const childGrant = await credentialScopes(child.id, conn);
  const scopes = match.scopes.filter(scope => match.grant.includes(scope) && childGrant.includes(scope));
  return { applicationId: child.id, userId: child.bot_user_id, installationId: row.id, scopes };
}

async function rotate(user, appId, installId) {
  const token = bots.TOKEN_PREFIX + crypto.randomBytes(24).toString('hex');
  const current = await db.transaction(async (t) => {
    await sourceApp(appId, user, t, true, true);
    const row = await t.get(INSTALL_SELECT + ' WHERE i.source_app_id=? AND i.id=?' + lock(t), [appId, installId]);
    if (!row || row.revoked_at) refuse('NOT_FOUND', 'Active installation not found.');
    const child = await t.get('SELECT * FROM bot_applications WHERE id=?', [row.child_app_id]);
    if (!child || !await activeChild(child, t)) refuse('CONFLICT', 'This installation is no longer active. Reinstall with the current permission grant.');
    await t.run('UPDATE bot_applications SET token_hash=?,updated_at=? WHERE id=? AND status=?', [bots.hashToken(token), now(), child.id, ACTIVE]);
    return row;
  });
  return { installation: safeInstall(current), token };
}
async function burnRow(row, conn) {
  const ts = now();
  await conn.run('UPDATE bot_installations SET revoked_at=?, active_slot=NULL WHERE id=? AND revoked_at IS NULL', [ts, row.id]);
  await conn.run('UPDATE bot_applications SET status=?,token_hash=?,updated_at=? WHERE id=?',
    ['disabled', hash(crypto.randomBytes(32)), ts, row.child_app_id]);
  await conn.run("UPDATE developer_api_keys SET status='revoked',revoked_at=?,revoked_reason='installation removed' WHERE bot_application_id=? AND status='active'",
    [ts, row.child_app_id]);
  const app = await conn.get('SELECT bot_user_id FROM bot_applications WHERE id=?', [row.child_app_id]);
  return app?.bot_user_id ? { server: row.target_server_id, bot: app.bot_user_id } : null;
}
async function cleanup(rows) {
  for (const membership of rows.filter(Boolean)) {
    await memberships.leave(membership.server, membership.bot).catch(error => {
      if (!['NOT_A_MEMBER','SERVER_NOT_FOUND'].includes(error?.code)) throw error;
    });
  }
}
async function remove(user, installId) {
  const member = await db.transaction(async (t) => {
    const row = await t.get(INSTALL_SELECT + ' WHERE i.id=?' + lock(t), [installId]);
    if (!row) refuse('NOT_FOUND', 'Installation not found.');
    const app = await t.get('SELECT owner_user_id FROM bot_applications WHERE id=?', [row.source_app_id]);
    if (app?.owner_user_id !== user && !await canManage(user, await community(row.target_server_id, t), t)) {
      refuse('NOT_FOUND', 'Installation not found.');
    }
    return burnRow(row, t);
  });
  await cleanup([member]);
}
// A source app disabled/deleted through the old management routes burns its
// installed children too. App removal itself is still performed by that route.
async function revokeSource(appId) {
  const members = await db.transaction(async t => {
    await t.run('UPDATE bot_install_links SET revoked_at=? WHERE source_app_id=? AND revoked_at IS NULL', [now(), appId]);
    const rows = await t.all('SELECT * FROM bot_installations WHERE source_app_id=? AND active_slot=1', [appId]);
    const out = [];
    for (const row of rows) out.push(await burnRow(row, t));
    return out;
  });
  await cleanup(members);
}
module.exports = { listInvites, createInvite, revokeInvite, preview, accept, listSource, listTarget, rotate, remove, revokeSource, activeChild, runtimeInstallation };
