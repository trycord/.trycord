'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const settings = require('../../src/services/settings');
const mail = require('../../src/services/mail');
const setup = require('../../src/services/quick-setup');

test('quick setup reads mail readiness from the configured provider, not an SMTP field', (t) => {
  t.mock.method(settings, 'get', () => '');
  t.mock.method(mail, 'describe', () => ({ mode: 'deomail', ready: true }));
  assert.deepEqual(setup.essentials().find(row => row.key === 'mail.mode'), {
    key: 'mail.mode', label: 'how to send verification and recovery mail', value: 'deomail', done: true,
  });
});

test('quick setup submits through the current mail provider only when ready', async (t) => {
  t.mock.method(settings, 'load', async () => {});
  let mode = 'disabled';
  t.mock.method(mail, 'describe', () => ({ mode, ready: true }));
  const send = t.mock.method(mail, 'send', async () => ({ mode, delivered: true }));
  assert.equal((await setup.testMail('fixture@example.test')).ok, false);
  assert.equal(send.mock.callCount(), 0);
  mode = 'resend';
  assert.equal((await setup.testMail('not-an-email')).ok, false);
  assert.deepEqual(await setup.testMail('fixture@example.test'), { ok: true, mode: 'resend' });
  assert.equal(send.mock.calls[0].arguments[0].kind, 'test');
});
