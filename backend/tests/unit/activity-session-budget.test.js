'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createSessionBudget } = require('../../src/services/activities/session-budget');

test('reserves the stricter fleet-wide and activity-specific cap atomically', () => {
  const budget = createSessionBudget({
    global: { sessions: 2, bots: 4 },
    activities: { relay: { botSessions: 1 }, bridge: { humans: 4 } },
  });
  const a = budget.reserve('relay', { humans: 1, bots: 3, expensive: true });
  assert.ok(a);
  assert.equal(budget.reserve('relay', { humans: 1, bots: 1 }), null);
  assert.equal(budget.reserve('bridge', { humans: 2, bots: 2 }), null);
  assert.equal(budget.reserve('bridge', { humans: 5 }), null);
  assert.equal(budget.snapshot().total.sessions, 1);
  const b = budget.reserve('bridge', { humans: 2, bots: 1 });
  assert.ok(b);
  assert.equal(budget.reserve('bridge', { humans: 1 }), null);
  a.release(); a.release();
  assert.equal(budget.snapshot().total.bots, 1);
  const c = budget.reserve('bridge', { humans: 2, bots: 2 });
  assert.ok(c);
  b.release(); c.release();
  assert.deepEqual(Object.values(budget.snapshot().total), [0, 0, 0, 0, 0]);
});

test('rejects unknown activities, invalid caps and non-integer reservations', () => {
  assert.throws(() => createSessionBudget({ global: { bots: -1 } }), TypeError);
  const budget = createSessionBudget({ activities: { relay: { expensiveSessions: 0 } } });
  assert.equal(budget.reserve('constructor', { humans: 1 }), null);
  assert.equal(budget.reserve('relay', { humans: 1.5 }), null);
  assert.equal(budget.reserve('relay', { humans: 1, bots: 0, expensive: true }), null);
  assert.equal(budget.reserve('relay', { humans: 0, bots: 1 }), null);
  assert.equal(budget.snapshot().total.sessions, 0);
});
