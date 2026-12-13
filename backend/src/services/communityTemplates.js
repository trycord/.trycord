// A template is a deliberately published skeleton, not a community export.
// Never select source names, settings, attachments, users, roles or other data
// for the snapshot. Only the baseline grants and overrides decide inclusion.
const crypto = require('node:crypto');
const db = require('../db');
const { escapeLike, now, uuid } = require('../util');
const servers = require('./servers');
const { CHANNEL_TYPES } = require('./channels');

const MAX_CHANNELS = 60;
const MAX_CATEGORIES = 20;
const FORMAT = 'trycord-community-template';
const LABEL = /^[\p{L}\p{N}]+(?:[ -][\p{L}\p{N}]+)*$/u;
const LINK_OR_MENTION = /@|(?:[a-z][a-z0-9+.-]*:\/\/|www\.|mailto:)|[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)*\.[\p{L}]{2,}(?:[\s\/:?#),.!]|$)/iu;
const typePrefix = { text: 'chat', forum: 'forum', voice: 'voice', stage: 'stage' };

function checkedText(value, maxLength) {
  return typeof value === 'string' ? value.trim().slice(0, maxLength) : '';
}

function unavailable() {
  return { code: 'NOT_FOUND', message: 'Template not found' };
}

function sourceIsPublic(source) {
  return !!source?.is_public && !source.deleted_at && (source.enforcement_state == null || source.enforcement_state === 'active');
}

function fingerprint(layout) {
  return crypto.createHash('sha256').update(JSON.stringify(layout)).digest('hex');
}

async function makeLayout(serverId, t = db) {
  // Opt-ins are limited to public communities. Discover listing is NOT
  // required, imposed, or published in this flow.
  const baseline = await t.get('SELECT permissions FROM roles WHERE server_id = ? AND is_default = 1', [serverId]);
  let permissions;
  try { permissions = new Set(JSON.parse(baseline?.permissions || '[]')); }
  catch { permissions = new Set(); }
  // Denies and unknown effects at either level are excluded even when a more
  // specific allow might make this type usable. Shared templates fail closed.
  const rows = await t.all(`SELECT c.id, c.category_id, c.type FROM channels c
    LEFT JOIN categories parent ON parent.id = c.category_id AND parent.server_id = c.server_id
    WHERE c.server_id = ? AND (c.category_id IS NULL OR parent.id IS NOT NULL)
    AND NOT EXISTS (SELECT 1 FROM channel_permission_overrides x WHERE x.channel_id = c.id AND (x.effect IS NULL OR x.effect <> 'allow'))
    AND NOT EXISTS (SELECT 1 FROM category_permission_overrides x WHERE x.category_id = c.category_id AND (x.effect IS NULL OR x.effect <> 'allow'))
    ORDER BY COALESCE(parent.position, -1), c.position, c.id LIMIT 240`, [serverId]);
  const categories = [];
  const channels = [];
  const categoryIds = new Map();
  const numberByType = {};
  for (const row of rows) {
    if (channels.length >= MAX_CHANNELS) break;
    if (!CHANNEL_TYPES.includes(row.type)) continue;
    const grant = row.type === 'voice' || row.type === 'stage' ? 'CONNECT' : 'SEND_MESSAGES';
    if (!permissions.has(grant)) continue;
    if (row.category_id && !categoryIds.has(row.category_id)) {
      if (categories.length >= MAX_CATEGORIES) continue;
      categoryIds.set(row.category_id, categories.length);
      categories.push({ name: 'Section ' + (categories.length + 1) });
    }
    const number = (numberByType[row.type] || 0) + 1;
    numberByType[row.type] = number;
    channels.push({ name: typePrefix[row.type] + '-' + number, type: row.type,
      category: row.category_id ? categoryIds.get(row.category_id) : null });
  }
  return { categories, channels };
}

function safeLabel(value) {
  const clean = checkedText(value, 32);
  return LABEL.test(clean) ? clean : '';
}

function applyLabels(rows, labels) {
  if (labels === undefined) return rows;
  if (!Array.isArray(labels) || labels.length !== rows.length) {
    throw { code: 'VALIDATION_ERROR', message: 'Template labels must match the reviewed layout.' };
  }
  return rows.map((row, i) => {
    const candidate = typeof labels[i] === 'string' ? labels[i].trim() : null;
    if (candidate == null || candidate.length > 32 || (candidate && !safeLabel(candidate))) {
      throw { code: 'VALIDATION_ERROR', message: 'Use only letters, numbers, single spaces or hyphens in public labels.' };
    }
    return { ...row, name: candidate || row.name };
  });
}

function safeDocument(row) {
  // Stored snapshots come from makeLayout, but apply the allowlist again at
  // the public boundary. Stored IDs cannot become download fields.
  const original = JSON.parse(row.layout);
  const categories = original.categories.slice(0, MAX_CATEGORIES).map((row, i) => ({
    name: safeLabel(row.name) || 'Section ' + (i + 1),
  }));
  const counts = {};
  const channels = original.channels.slice(0, MAX_CHANNELS).filter(channel =>
    CHANNEL_TYPES.includes(channel.type) && (channel.category === null ||
      (Number.isInteger(channel.category) && channel.category >= 0 && channel.category < categories.length))
  ).map(channel => {
    const number = (counts[channel.type] || 0) + 1;
    counts[channel.type] = number;
    return { name: safeLabel(channel.name) || typePrefix[channel.type] + '-' + number, type: channel.type, category: channel.category };
  });
  return { format: FORMAT, version: 1, title: checkedText(row.title, 64), summary: checkedText(row.summary, 300),
    layout: { categories, channels } };
}

async function ownerSource(serverId, owner, t) {
  const source = await t.get('SELECT owner_id, is_public, deleted_at, enforcement_state FROM servers WHERE id = ?', [serverId]);
  if (!source || String(source.owner_id) !== String(owner)) {
    throw { code: 'PERMISSION_DENIED', message: 'Only the current community owner can manage its template.' };
  }
  return source;
}

async function manage(serverId, owner) {
  return db.transaction(async t => {
    const source = await ownerSource(serverId, owner, t);
    const listing = await t.get('SELECT id, owner_id, title, summary, layout FROM community_templates WHERE server_id = ?', [serverId]);
    const publicSource = sourceIsPublic(source);
    const layout = publicSource ? await makeLayout(serverId, t) : { categories: [], channels: [] };
    return {
      publicSource, layout, fingerprint: fingerprint(layout),
      listing: listing && String(listing.owner_id) === String(owner) ? { id: listing.id, active: publicSource && String(listing.owner_id) === String(owner), document: safeDocument(listing) } : null,
    };
  });
}

async function publish(serverId, owner, input) {
  const title = checkedText(input?.title, 64);
  const summary = checkedText(input?.summary, 300);
  if (!title) throw { code: 'VALIDATION_ERROR', message: 'Enter a public template name.' };
  if (LINK_OR_MENTION.test(title) || LINK_OR_MENTION.test(summary)) {
    throw { code: 'VALIDATION_ERROR', message: 'Keep public listing text free of links and mentions.' };
  }
  return db.transaction(async t => {
    const source = await ownerSource(serverId, owner, t);
    if (!sourceIsPublic(source)) throw { code: 'PERMISSION_DENIED', message: 'Only active public communities can publish templates. Discover listing is not required.' };
    const layout = await makeLayout(serverId, t);
    if (!layout.channels.length) throw { code: 'VALIDATION_ERROR', message: 'There are no eligible channels to publish.' };
    if (fingerprint(layout) !== input?.fingerprint) throw { code: 'CONFLICT', message: 'The template preview changed. Reload and review it before publishing.' };
    const labeledLayout = {
      categories: applyLabels(layout.categories, input?.labels?.categories),
      channels: applyLabels(layout.channels, input?.labels?.channels),
    };
    const prev = await t.get('SELECT id, owner_id FROM community_templates WHERE server_id = ?', [serverId]);
    const id = prev && String(prev.owner_id) === String(owner) ? prev.id : uuid();
    const published = now();
    if (prev) {
      await t.run('UPDATE community_templates SET id = ?, owner_id = ?, title = ?, summary = ?, layout = ?, published_at = ? WHERE server_id = ?',
        [id, owner, title, summary, JSON.stringify(labeledLayout), published, serverId]);
    } else {
      await t.run('INSERT INTO community_templates (id, server_id, owner_id, title, summary, layout, published_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [id, serverId, owner, title, summary, JSON.stringify(labeledLayout), published]);
    }
    return { id };
  });
}

async function unpublish(serverId, owner) {
  return db.transaction(async t => {
    await ownerSource(serverId, owner, t);
    await t.run('DELETE FROM community_templates WHERE server_id = ?', [serverId]);
    return { ok: true };
  });
}

// Never expose the source information, including its identity or owner.
const publicFrom = ` FROM community_templates t JOIN servers s ON s.id = t.server_id
  WHERE s.owner_id = t.owner_id AND s.is_public = 1 AND s.deleted_at IS NULL
  AND (s.enforcement_state IS NULL OR s.enforcement_state = 'active')`;
const fields = 'SELECT t.id, t.title, t.summary, t.layout, t.published_at';
async function list({ q, page } = {}) {
  const number = Math.max(1, Math.min(1000, parseInt(page, 10) || 1));
  const size = 12;
  const like = '%' + escapeLike(checkedText(q, 100).toLowerCase()) + '%';
  const rows = await db.all(fields + publicFrom +
    " AND (LOWER(t.title) LIKE ? ESCAPE '!' OR LOWER(t.summary) LIKE ? ESCAPE '!') ORDER BY t.published_at DESC, t.id LIMIT ? OFFSET ?",
    [like, like, size + 1, (number - 1) * size]);
  return { page: number, hasMore: rows.length > size, items: rows.slice(0, size).map(row => ({
    id: row.id, publishedAt: row.published_at, document: safeDocument(row),
  })) };
}

async function download(id) {
  const row = await db.get(fields + publicFrom + ' AND t.id = ?', [id]);
  if (!row) throw unavailable();
  return safeDocument(row);
}

const MAX_IMPORT_BYTES = 24 * 1024;
function badImport(message) {
  throw { code: 'VALIDATION_ERROR', message };
}

function exactKeys(value, keys) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    && Object.keys(value).length === keys.length
    && keys.every(key => Object.prototype.hasOwnProperty.call(value, key));
}

function importedLabel(value) {
  if (typeof value !== 'string' || value.length > 32 || !safeLabel(value)) {
    badImport('Template labels must be at most 32 letters, numbers, single spaces or hyphens.');
  }
  return value.trim();
}

function importPreview(raw) {
  if (typeof raw !== 'string' || Buffer.byteLength(raw, 'utf8') > MAX_IMPORT_BYTES) {
    badImport('Choose a Trycord template JSON file up to 24 KB.');
  }
  let source;
  try { source = JSON.parse(raw.replace(/^\uFEFF/, '')); }
  catch { badImport('The file is not valid JSON.'); }
  if (!exactKeys(source, ['format', 'version', 'title', 'summary', 'layout'])
      || source.format !== FORMAT || source.version !== 1) {
    badImport('Only Trycord community template files in format version 1 are supported.');
  }
  if (typeof source.title !== 'string' || source.title.length > 64 || !source.title.trim()
      || typeof source.summary !== 'string' || source.summary.length > 300
      || /[\p{Cc}\p{Cf}]/u.test(source.title)
      || /[\p{Cc}\p{Cf}]/u.test(source.summary.replace(/[\n\r\t]/g, ''))
      || LINK_OR_MENTION.test(source.title) || LINK_OR_MENTION.test(source.summary)) {
    badImport('The template title or description is invalid. Links, mentions and invisible controls are not allowed.');
  }
  const layout = source.layout;
  if (!exactKeys(layout, ['categories', 'channels'])
      || !Array.isArray(layout.categories) || layout.categories.length > MAX_CATEGORIES
      || !Array.isArray(layout.channels) || !layout.channels.length || layout.channels.length > MAX_CHANNELS) {
    badImport('The layout needs 1–60 channels and can have at most 20 categories.');
  }
  // Rebuild every object explicitly. Do not copy unknown properties, inspect
  // remote URLs, honor credentials, or pass anything outside this allowlist
  // to the private community creator.
  const categories = layout.categories.map(row => {
    if (!exactKeys(row, ['name'])) badImport('A category may contain only a public name.');
    return { name: importedLabel(row.name) };
  });
  const channels = layout.channels.map(row => {
    if (!exactKeys(row, ['name', 'type', 'category']) || !CHANNEL_TYPES.includes(row.type)) {
      badImport('A channel may contain only its public name, supported type and category.');
    }
    const category = row.category;
    if (category !== null && (!Number.isInteger(category) || category < 0 || category >= categories.length)) {
      badImport('A channel refers to a category that is not in this file.');
    }
    return { name: importedLabel(row.name), type: row.type, category };
  });
  const document = { format: FORMAT, version: 1, title: source.title.trim(), summary: source.summary.trim(),
    layout: { categories, channels } };
  return { document, fingerprint: fingerprint(document) };
}

async function makePrivateCommunity(layout, user, inputName) {
  const name = checkedText(inputName, 64);
  if (!name) badImport('Enter a name for your new private community.');
  if (!layout.channels.length) throw unavailable();
  return servers.create({ name, isPublic: false, isDiscoverable: false }, user, layout);
}

async function useTemplate(id, user, input) {
  const document = await download(id);
  return makePrivateCommunity(document.layout, user, input?.name);
}

async function importTemplate(user, input) {
  const preview = importPreview(input?.raw);
  if (input?.fingerprint !== preview.fingerprint) {
    throw { code: 'CONFLICT', message: 'The file changed after preview. Review the current file before importing it.' };
  }
  return makePrivateCommunity(preview.document.layout, user, input?.name);
}

module.exports = { manage, publish, unpublish, list, download, useTemplate, importPreview, importTemplate };
