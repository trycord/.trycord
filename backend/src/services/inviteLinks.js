'use strict';

// Only the configured local client is allowed to bypass external preview fetching.
// A link to another instance cannot be queried against this instance's API.
function localInviteCode(raw, clientBase, mount = process.env.TRYCORD_APP_MOUNT || '/app') {
  try {
    const link = new URL(raw), base = new URL(clientBase);
    if (!['http:', 'https:'].includes(link.protocol) || link.origin !== base.origin ||
      link.username || link.password || link.search || link.hash) return null;
    const root = base.pathname.replace(/\/+$/, '');
    const candidates = [root + '/invite/'];
    if (!root && /^\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]+$/.test(mount)) candidates.push(mount + '/invite/');
    const prefix = candidates.find(value => link.pathname.startsWith(value));
    if (!prefix) return null;
    const code = link.pathname.slice(prefix.length);
    return /^[a-z\d][a-z\d-]{1,22}[a-z\d]$/i.test(code) ? code.toUpperCase() : null;
  } catch { return null; }
}

function configuredInviteCode(raw, { clientBase, clientOrigins = '', mount = process.env.TRYCORD_APP_MOUNT || '/app' } = {}) {
  const bases = [clientBase, ...String(clientOrigins).split(',').map(value => value.trim()).filter(value => value && !value.includes('*'))];
  for (const base of bases) {
    const code = localInviteCode(raw, base, mount);
    if (code) return code;
  }
  return null;
}
module.exports = { localInviteCode, configuredInviteCode };
