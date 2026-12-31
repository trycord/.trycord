const { test } = require('node:test');
const assert = require('node:assert/strict');

test('New Year countdown matches Bucharest midnight and expires automatically', async () => {
  const { START, MIDNIGHT, END, countdownAt } = await import('../js/new-year-clock.mjs');
  assert.equal(MIDNIGHT, Date.parse('2026-12-31T22:00:00Z'));
  assert.equal(countdownAt(START-1).phase, 'hidden');
  assert.deepEqual(countdownAt(START), {phase:'countdown',hours:'24',minutes:'00',seconds:'00'});
  assert.deepEqual(countdownAt(MIDNIGHT-3661000), {phase:'countdown',hours:'01',minutes:'01',seconds:'01'});
  assert.equal(countdownAt(MIDNIGHT-1).seconds, '01');
  assert.deepEqual(countdownAt(MIDNIGHT), {phase:'celebrate',hours:'00',minutes:'00',seconds:'00'});
  assert.equal(countdownAt(END-1).phase, 'celebrate');
  assert.equal(countdownAt(END).phase, 'hidden');
});
