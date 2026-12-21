'use strict';

const db = require('../../db');
const bots = require('../bots');
const { now, uuid } = require('../../util');
const { hasChannelPermission } = require('../permissions');
const { readScopes } = require('../apiKeys');
const { ownerActive } = require('./independentBotApplications');

const MAX_COMMANDS = 100;
const select = 'SELECT * FROM independent_bot_commands';
const lock = conn => conn.dialect === 'mysql' ? ' FOR UPDATE' : '';

async function list(appId) {
  return (await db.all(select + ' WHERE application_id=? ORDER BY name LIMIT ' + MAX_COMMANDS, [appId]))
    .map(bots.commandShape);
}

async function register(appId, input) {
  const { name, response, desc, options } = bots.commandDefinition(input);
  return db.transaction(async conn => {
    // All writers serialize against the app, not the set of commands currently present.
    if (!await conn.get('SELECT id FROM independent_bot_applications WHERE id=?' + lock(conn), [appId])) return null;
    const existing = await conn.get(select + ' WHERE application_id=? AND name=?', [appId, name]);
    const ts = now();
    const id = existing?.id || uuid();
    if (existing) {
      await conn.run('UPDATE independent_bot_commands SET description=?,response=?,options=?,updated_at=? WHERE id=? AND application_id=?',
        [desc, response, options, ts, id, appId]);
    } else {
      const count = await conn.get('SELECT COUNT(*) AS n FROM independent_bot_commands WHERE application_id=?', [appId]);
      if (Number(count.n) >= MAX_COMMANDS) {
        throw Object.assign(new Error('This app has reached its limit of 100 slash commands.'), { code: 'CONFLICT' });
      }
      await conn.run('INSERT INTO independent_bot_commands (id,application_id,name,description,response,options,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?)',
        [id, appId, name, desc, response, options, ts, ts]);
    }
    return bots.commandShape(await conn.get(select + ' WHERE id=? AND application_id=?', [id, appId]));
  });
}

async function remove(appId, id) {
  const result = await db.run('DELETE FROM independent_bot_commands WHERE application_id=? AND id=?', [appId, id]);
  return result.changes > 0;
}

async function resolve(serverId, name) {
  // Existing local commands retain precedence. Among global collisions the
  // oldest installation wins, deterministically even with identical timestamps.
  const row = await db.get(`SELECT c.response,c.options,i.id AS installation_id,i.child_app_id,i.application_id
    FROM independent_bot_installations i
    JOIN independent_bot_commands c ON c.application_id=i.application_id
    JOIN bot_applications b ON b.id=i.child_app_id AND b.installation_id=i.id AND b.server_id=i.target_server_id
    WHERE i.target_server_id=? AND i.active_slot=1 AND i.revoked_at IS NULL AND b.status='active' AND c.name=?
    ORDER BY i.installed_at,i.id LIMIT 1`, [serverId, name]);
  return row ? {
    appId: row.child_app_id, independentAppId: row.application_id, installationId: row.installation_id,
    response: row.response, options: row.options,
  } : null;
}

async function canReply(hit, channel, bot, conn, lockGrant = true) {
  // Recheck the grant and the bot's channel permissions inside the message
  // transaction. Revocation and this check serialize on the install row.
  const grant = await conn.get('SELECT scopes FROM independent_bot_installations WHERE id=? AND application_id=?'
    + ' AND target_server_id=? AND child_app_id=? AND active_slot=1 AND revoked_at IS NULL' + (lockGrant ? lock(conn) : ''),
  [hit.installationId, hit.independentAppId, channel.server_id, hit.appId]);
  if (!grant || !readScopes(grant.scopes).includes('messages:write') || !bot.bot_user_id) return false;
  const app = await conn.get('SELECT owner_user_id,scopes FROM independent_bot_applications WHERE id=?', [hit.independentAppId]);
  if (!app || !readScopes(app.scopes).includes('messages:write') || !await ownerActive(app.owner_user_id, conn)) return false;
  const allowed = await conn.get(`SELECT b.id FROM bot_applications b
    JOIN users u ON u.id=b.bot_user_id AND u.is_bot=1
    JOIN server_members m ON m.server_id=b.server_id AND m.user_id=u.id
    JOIN servers s ON s.id=b.server_id
    JOIN channels c ON c.id=? AND c.server_id=s.id AND c.type='text'
    WHERE b.id=? AND b.server_id=? AND b.installation_id=? AND b.bot_user_id=? AND b.status='active'
    AND s.deleted_at IS NULL AND COALESCE(s.enforcement_state,'') NOT IN ('removed','suspended')`,
  [channel.id, hit.appId, channel.server_id, hit.installationId, bot.bot_user_id]);
  return Boolean(allowed)
    && await hasChannelPermission(bot.bot_user_id, channel.server_id, channel.id, 'SEND_MESSAGES', conn);
}

// Catalog requests are channel-only. The browser never transmits the draft
// or a search prefix; it filters this bounded list on the device.
async function suggest(channel) {
  if (channel.type !== 'text') return [];
  try {
    await require('../botCards').checkEncryption(db, channel.id);
  } catch (error) {
    if (error.code === 'E2EE_VALIDATION_ERROR') return [];
    throw error;
  }
  const rows = await db.all(`SELECT ranked.* FROM (
    SELECT c.name,c.description,c.options,b.name AS app_name,b.bot_user_id,
      i.id AS installation_id,i.child_app_id,i.application_id,
      ROW_NUMBER() OVER (PARTITION BY c.name ORDER BY i.installed_at,i.id) AS priority
    FROM independent_bot_installations i
    JOIN independent_bot_commands c ON c.application_id=i.application_id
    JOIN bot_applications b ON b.id=i.child_app_id AND b.installation_id=i.id AND b.server_id=i.target_server_id
    WHERE i.target_server_id=? AND i.active_slot=1 AND i.revoked_at IS NULL AND b.status='active'
      AND NOT EXISTS (
        SELECT 1 FROM bot_commands local_command
        JOIN bot_applications local_app ON local_app.id=local_command.application_id
        WHERE local_app.server_id=i.target_server_id AND local_command.name=c.name
      )
  ) ranked WHERE ranked.priority=1 ORDER BY ranked.name LIMIT 100`, [channel.server_id]);
  const grants = new Map();
  const suggestions = [];
  for (const row of rows) {
    if (!grants.has(row.installation_id)) {
      grants.set(row.installation_id, await canReply({
        appId: row.child_app_id, independentAppId: row.application_id, installationId: row.installation_id,
      }, channel, row, db, false));
    }
    if (grants.get(row.installation_id)) suggestions.push({
      name: row.name, description: row.description || null, appName: row.app_name,
      options: bots.readOptions(row.options).map(({ name, type, choices, required }) => ({
        name, type, required, ...(type === 'choice' && Array.isArray(choices) ? { choices } : {}),
      })),
    });
  }
  return suggestions;
}

module.exports = { list, register, remove, resolve, canReply, suggest };
