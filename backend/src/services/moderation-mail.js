'use strict';

const db = require('../db');
const jobs = require('./jobs');
const mail = require('./mail');
const settings = require('./settings');
const { clientUrl } = require('./clientLinks');

const KIND = 'moderation_action_email';
const enabled = () => settings.read('mail.moderationNotices', true) !== false && mail.mode() !== 'disabled';
const labels = {
  WARNING: { subject: 'Trycord account warning', text: 'A warning was added to your Trycord account.' },
  SUSPENSION: { subject: 'Trycord account suspension', text: 'Your Trycord account was temporarily suspended.' },
  ACCOUNT_BAN: { subject: 'Trycord account ban', text: 'Your Trycord account was banned from this instance.' },
};
const validId = value => typeof value === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value);
const addressPattern = /^[^@\s,<>]+@[^@\s,<>]+\.[^@\s,<>]+$/;
const escapeHtml = value => String(value).replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[char]);

function appealUrl(actionId, configured = clientUrl()) {
  if (!validId(actionId)) return null;
  try {
    const base = new URL(configured);
    const localHttp = base.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(base.hostname);
    if ((base.protocol !== 'https:' && !localHttp) || base.username || base.password || base.search || base.hash) return null;
    // Keep an installed mount (/app, for example), but drop an explicit index.
    const mount = base.pathname.replace(/\/[^/]+\.(?:html?|php|aspx?)$/i, '').replace(/\/+$/, '');
    base.pathname = mount + '/support/tickets';
    // The existing appeal ID proves possession for signed-out appeals. The
    // fragment avoids sending it in HTTP requests or referrers.
    base.hash = 'appeal=' + encodeURIComponent(actionId);
    return base.href;
  } catch {
    return null;
  }
}

async function enqueue(actionId, actionType, recipient) {
  if (!Object.hasOwn(labels, actionType) || !recipient?.email_verified_at ||
      !addressPattern.test(recipient.email || '') || !enabled()) return false;
  await jobs.enqueue(KIND, { actionId, verifiedAt: recipient.email_verified_at },
    { id: actionId, maxAttempts: 5, backoffMs: 30_000 });
  return true;
}

async function deliver({ actionId, verifiedAt } = {}) {
  if (!validId(actionId) || typeof verifiedAt !== 'string' || !enabled()) return;
  const row = await db.get(
    `SELECT a.action_type, a.expires_at, u.email FROM moderation_actions a
     JOIN users u ON u.id = a.target_id
     WHERE a.id = ? AND a.server_id IS NULL AND a.target_type = 'user' AND a.status = 'ACTIVE'
       AND u.email_verified_at = ?`, [actionId, verifiedAt]);
  if (!row || !Object.hasOwn(labels, row.action_type) || !addressPattern.test(row.email || '')) return;
  const end = row.expires_at ? new Date(row.expires_at) : null;
  if (end && (!Number.isFinite(end.getTime()) || end.getTime() <= Date.now())) return;
  const url = appealUrl(actionId);
  if (!url) throw new Error('Moderation email needs a valid HTTPS client or public URL.');
  const { subject, text: outcome } = labels[row.action_type];
  const expiry = end ? ' This action expires ' + end.toISOString().replace('T', ' ').slice(0, 16) + ' UTC.' : '';
  const cta = 'Think we got it wrong? Submit an appeal ticket.';
  const note = 'Keep this link private. You can use it even if you cannot sign in.';
  try {
    await mail.send({ to: row.email, subject, kind: 'moderation-action',
      text: outcome + expiry + '\n\n' + cta + '\n' + url + '\n\n' + note,
      html: '<p>' + escapeHtml(outcome + expiry) + '</p><p><a href="' + escapeHtml(url) + '">'
        + escapeHtml(cta) + '</a></p><p>' + escapeHtml(note) + '</p>',
    });
  } catch {
    // Job diagnostics must never retain addresses, appeal URLs or provider bodies.
    throw new Error('The configured mail provider could not deliver a moderation notice.');
  }
}

module.exports = { KIND, enqueue, deliver, appealUrl };
