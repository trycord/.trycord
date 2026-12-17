const { URL } = require('node:url');
const settings = require('./settings');

const layouts = ['stack', 'grid'];
const palettes = ['obsidian', 'cinder', 'mist'];
const audiences = ['public', 'friends', 'private'];
const empty = () => ({ version: 1, layout: 'stack', palette: 'obsidian', widgets: [] });
const enabled = () => settings.read('features.personalSpaces', false) === true;
const allowedKeys = (value, fields) => value && typeof value === 'object' && !Array.isArray(value) &&
  Object.keys(value).every(key => fields.includes(key));
const bad = (message) => { throw Object.assign(new Error(message), { code: 'VALIDATION_ERROR' }); };

function text(value, limit, field) {
  if (typeof value !== 'string' || value.length > limit || /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u202A-\u202E\u2066-\u2069]/u.test(value) || !value.trim()) bad('Invalid ' + field + '.');
  return value.trim();
}

function validate(space) {
  if (!allowedKeys(space, ['version','layout','palette','widgets']) || space.version !== 1 ||
      !layouts.includes(space.layout) || !palettes.includes(space.palette) ||
      !Array.isArray(space.widgets) || space.widgets.length > 8) bad('Invalid personal space configuration.');
  const ids = new Set();
  return { version: 1, layout: space.layout, palette: space.palette, widgets: space.widgets.map((widget) => {
    if (!allowedKeys(widget, ['id','kind','title','content','audience']) || !['text','link'].includes(widget.kind) ||
      !audiences.includes(widget.audience) || typeof widget.id !== 'string' || !/^[a-zA-Z0-9_-]{1,48}$/.test(widget.id) ||
      ids.has(widget.id)) bad('Invalid or duplicate personal space widget.');
    ids.add(widget.id);
    const title = text(widget.title, 64, 'widget title');
    let content = text(widget.content, widget.kind === 'link' ? 500 : 600, 'widget content');
    if (widget.kind === 'link') {
      let url;
      try { url = new URL(content); } catch { bad('Use a complete HTTPS link.'); }
      if (url.protocol !== 'https:' || !url.hostname || url.username || url.password) bad('Use an HTTPS link without credentials.');
      content = url.href;
      if (content.length > 500) bad('The link is too long.');
    }
    return { id: widget.id, kind: widget.kind, title, content, audience: widget.audience };
  }) };
}

function read(stored) {
  try { return validate(JSON.parse(stored)); } catch { return empty(); }
}

// Called only after privacy.canViewProfile allows this viewer. Relationship
// checks are server-owned. Never serialize hidden widgets or their metadata.
function project(stored, relation) {
  const space = read(stored);
  if (relation === 'self') return space;
  return { ...space, widgets: space.widgets.filter(w => w.audience === 'public' ||
    (w.audience === 'friends' && relation === 'friend')).map(({ audience, ...widget }) => widget) };
}

module.exports = { enabled, validate, read, project };
