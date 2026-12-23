'use strict';

// Remote restart is deliberately deployment-only. A settings write cannot turn
// an unsupervised process into a supervised process. Operator opts in ONLY
// after confirming that the supervisor will restart an exit with code 75.
const { randomUUID } = require('node:crypto');
const RESTART_EXIT = 75;
const CONFIRMATION = 'restart backend';
function supervisorPolicy(env) {
  const requested = env.TRYCORD_SELF_RESTART;
  if (requested === 'pm2' && env.PM2_HOME && /^\d+$/.test(env.NODE_APP_INSTANCE || env.pm_id || '')) return 'pm2';
  if (requested === 'systemd' && /^[a-f0-9]{32}$/i.test(env.INVOCATION_ID || '')) return 'systemd';
  return null;
}
function createRestartController({ supervisor = null, restart = null, schedule = setTimeout, isDraining = () => false } = {}) {
  const nonce = randomUUID();
  let pending = false;
  const status = () => ({ available: !!supervisor && typeof restart === 'function', pending: pending || isDraining(), supervisor, nonce: supervisor ? nonce : null });
  async function request(confirmation, expectedNonce, audit) {
    if (!status().available) throw {code:'FEATURE_DISABLED',message:'Backend restart is disabled. Configure a supported supervisor and explicitly opt in at deployment.'};
    if (confirmation !== CONFIRMATION) throw {code:'VALIDATION_ERROR',message:'Explicit confirmation is required to restart the backend.'};
    if (expectedNonce !== nonce) throw {code:'CONFLICT',message:'Backend changed since restart status was read. Reload the page before confirming.'};
    if (pending || isDraining()) throw {code:'CONFLICT',message:'Backend restart or shutdown already in progress.'};
    // Reserve BEFORE awaiting the audit write, so concurrent approvals cannot
    // both schedule a restart. No audit record means no action.
    pending = true;
    try { await audit(); } catch { pending = false; throw {code:'CONFLICT',message:'Restart not scheduled: the audit record could not be saved.'}; }
    if (isDraining()) { pending = false; throw {code:'CONFLICT',message:'Backend shutdown already in progress.'}; }
    schedule(() => restart(), 750);
    return { available: true, pending: true, supervisor, nonce: null };
  }
  return { status, request };
}
module.exports = { RESTART_EXIT, CONFIRMATION, supervisorPolicy, createRestartController };
