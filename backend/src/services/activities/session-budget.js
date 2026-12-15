'use strict';

const keys = ['sessions', 'humans', 'bots', 'botSessions', 'expensiveSessions'];

function zero() {
  return Object.fromEntries(keys.map(key => [key, 0]));
}

function limitsFor(caps) {
  const limits = Object.fromEntries(keys.map(key => [key, caps?.[key] ?? Infinity]));
  for (const limit of Object.values(limits)) {
    if (limit !== Infinity && (!Number.isSafeInteger(limit) || limit < 0)) throw new TypeError('Invalid activity budget limit');
  }
  return limits;
}

// Count logical simulation resources, not invented CPU or memory estimates.
// A reservation is process-local; there are no workers, timers, or DB writes.
function createSessionBudget({ global, activities = {} } = {}) {
  const globalLimits = limitsFor(global);
  const localLimits = new Map(Object.entries(activities).map(([id, caps]) => [id, limitsFor(caps)]));
  const usage = new Map([...localLimits.keys()].map(id => [id, zero()]));
  const total = zero();

  function reserve(id, { humans, bots = 0, expensive = false } = {}) {
    const current = usage.get(id);
    if (!current || !Number.isSafeInteger(humans) || humans < 1 ||
        !Number.isSafeInteger(bots) || bots < 0 || typeof expensive !== 'boolean') return null;
    const delta = { sessions: 1, humans, bots, botSessions: Number(bots > 0), expensiveSessions: Number(expensive) };
    const limits = localLimits.get(id);
    if (keys.some(key => !Number.isSafeInteger(total[key] + delta[key]) ||
        total[key] + delta[key] > globalLimits[key] || current[key] + delta[key] > limits[key])) return null;
    for (const key of keys) {
      total[key] += delta[key];
      current[key] += delta[key];
    }
    let released = false;
    return Object.freeze({ release() {
      if (released) return;
      released = true;
      for (const key of keys) {
        total[key] -= delta[key];
        current[key] -= delta[key];
      }
    } });
  }
  return Object.freeze({
    reserve,
    snapshot: () => ({ total: { ...total },
      activities: Object.fromEntries([...usage].map(([id, value]) => [id, { ...value }])) }),
  });
}

module.exports = { createSessionBudget };
