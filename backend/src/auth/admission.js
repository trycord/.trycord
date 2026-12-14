const features = require('../features');

// Values in registration_pending: 0 not held, 1 manual policy, 2 connection policy.
const MANUAL_REVIEW = 1;
const CONNECTION_REVIEW = 2;

function pendingApproval(user) {
  if (!user || user.approved_at || Number(user.is_bot) === 1) return false;
  // Old rows cannot distinguish pre-approval accounts from pending signups.
  // Keep their prior switch-dependent behavior, without guessing their identity.
  if (user.registration_pending == null) return !!features.current.registrationApproval;
  return [MANUAL_REVIEW, CONNECTION_REVIEW].includes(Number(user.registration_pending));
}

module.exports = { pendingApproval, MANUAL_REVIEW, CONNECTION_REVIEW };
