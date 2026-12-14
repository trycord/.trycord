const features = require('../features');

function pendingApproval(user) {
  if (!user || user.approved_at || Number(user.is_bot) === 1) return false;
  // Old rows cannot distinguish pre-approval accounts from pending signups.
  // Keep their prior switch-dependent behavior, without guessing their identity.
  if (user.registration_pending == null) return !!features.current.registrationApproval;
  return Number(user.registration_pending) === 1;
}

module.exports = { pendingApproval };
