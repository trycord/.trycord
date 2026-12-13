'use strict';

const { EventEmitter } = require('node:events');
const assert = require('node:assert/strict');
const https = require('node:https');
const test = require('node:test');
const settings = require('../../src/services/settings');
const mail = require('../../src/services/mail');

test('built-in providers use fixed guarded targets, independent keys, and provider-specific contracts', async (t) => {
  let response = { status: 200, body: '{"success":true,"email_id":"fixture"}' };
  const requests = [];
  const values = {
    'mail.mode': 'deomail',
    'mail.from': 'Trycord <verified@example.com>',
  };
  t.mock.method(settings, 'read', (key, fallback) => values[key] ?? fallback);
  t.mock.method(settings, 'isLoaded', () => true);
  t.mock.method(settings, 'source', () => 'environment');
  t.mock.method(settings, 'secretValue', (key) => ({ 'mail.deomailApiKey': 'deo_fixture', 'mail.resendApiKey': 're_fixture', 'mail.apiKey': 'not-for-a-built-in' })[key]);
  t.mock.method(https, 'request', (endpoint, options, handle) => {
    const req = new EventEmitter();
    req.end = (data) => {
      requests.push({ endpoint, options, payload: JSON.parse(data) });
      const res = new EventEmitter();
      res.statusCode = response.status;
      res.destroy = () => {};
      handle(res);
      if (response.body) res.emit('data', Buffer.from(response.body));
      res.emit('end');
    };
    return req;
  });

  assert.ok(mail.MODES.includes('disabled') && mail.MODES.includes('smtp') && mail.MODES.includes('api'));
  assert.ok(mail.describe().ready);
  assert.deepEqual(mail.describe().secrets['mail.deomailApiKey'], { set: true, readable: true, source: 'environment' });
  assert.equal(https.request.mock.callCount(), 0, 'validation does not connect');
  const message = { to: 'recipient@example.com', subject: 'Reset your password', text: 'private-reset-link', html: '<p>private-reset-link</p>', kind: 'password-reset' };
  assert.equal((await mail.send(message)).delivered, true);
  const deo = requests[0];
  assert.equal(deo.endpoint, 'https://api.deomail.com/v1/send');
  assert.equal(deo.options.headers['X-API-Key'], 'deo_fixture');
  assert.equal(deo.options.lookup, require('../../src/services/netguard').guardedLookup);
  assert.ok(deo.options.signal instanceof AbortSignal);
  assert.deepEqual(deo.payload, { from: 'verified@example.com', to: [message.to], subject: message.subject, text: message.text, html: message.html, fingerprint: false });

  values['mail.mode'] = 'resend';
  response.body = '{"id":"fixture"}';
  assert.equal((await mail.test(message.to)).delivered, true);
  const resend = requests[1];
  assert.equal(resend.endpoint, 'https://api.resend.com/emails');
  assert.equal(resend.options.headers.Authorization, 'Bearer re_fixture');
  assert.equal(resend.payload.from, 'Trycord <verified@example.com>');
  assert.ok(!('fingerprint' in resend.payload));
  assert.deepEqual(resend.payload.to, [message.to]);

  response = { status: 307, body: 'private-reset-link re_fixture' };
  await assert.rejects(mail.send(message), { message: 'email delivery failed: the provider refused the message (HTTP 307)' });
  assert.equal(requests.length, 3, 'redirects are not followed');
  response = { status: 200, body: '{"error":"private-reset-link re_fixture"}' };
  await assert.rejects(mail.send(message), /did not confirm acceptance/);
  response.body = 'x'.repeat(17000);
  await assert.rejects(mail.send(message), /response was too large/);

  values['mail.from'] = '';
  assert.equal(mail.validateCurrent().ok, false);
  assert.equal((await mail.test(message.to)).ok, false);
  assert.equal(requests.length, 5, 'invalid configuration never connects');
});

test('SMTP test verifies the relay without claiming a message was sent', async (t) => {
  const values = { 'mail.mode': 'smtp', 'mail.smtpHost': 'test-relay.example.com', 'mail.smtpPort': 587 };
  t.mock.method(settings, 'read', (key, fallback) => values[key] ?? fallback);
  t.mock.method(settings, 'secretValue', () => null);
  const nodemailer = require('nodemailer');
  const verify = t.mock.fn(async () => true);
  t.mock.method(nodemailer, 'createTransport', () => ({ verify }));
  const result = await mail.test();
  assert.equal(result.ok, true);
  assert.equal(result.delivered, false);
  assert.match(result.detail, /no email was sent/);
  assert.equal(verify.mock.callCount(), 1);
});

test('DeoMail diagnostics are actionable and never expose upstream response data', async (t) => {
  const values = { 'mail.mode': 'deomail', 'mail.from': 'private-sender@example.com' };
  const secret = 'fixture-deomail-key';
  const upstreamMessage = secret + ' private-sender@example.com private-recipient@example.com';
  t.mock.method(settings, 'read', (key, fallback) => values[key] ?? fallback);
  t.mock.method(settings, 'secretValue', () => secret);
  let status;
  let body;
  t.mock.method(https, 'request', (_endpoint, _options, handle) => {
    const req = new EventEmitter();
    req.end = () => {
      const res = new EventEmitter();
      res.statusCode = status;
      res.destroy = () => {};
      handle(res);
      res.emit('data', Buffer.from(body));
      res.emit('end');
    };
    return req;
  });

  for (const [testStatus, code, message] of [
    [401, 'INVALID_KEY', /active DeoMail key/],
    [401, 'KEY_EXPIRED', /expired/],
    [403, 'PERMISSION_DENIED', /send permission/],
    [403, 'SENDER_NOT_AUTHORIZED', /Verify the sender/],
    [403, 'RISK_BLOCKED', /Review the restriction/],
    [429, 'RATE_LIMITED', /hourly API limit/],
    [429, 'QUOTA_EXCEEDED', /daily sending quota/],
    [500, 'DELIVERY_FAILED', /Check the provider’s activity/],
    [403, 'KEY_EXPIRED', /HTTP 403/],
    [429, '__proto__', /HTTP 429/],
    [401, upstreamMessage, /HTTP 401/],
  ]) {
    status = testStatus;
    body = JSON.stringify({ code, error: upstreamMessage });
    const output = await mail.test('private-recipient@example.com');
    assert.equal(output.ok, false);
    assert.match(output.error, message);
    assert.doesNotMatch(output.error, /fixture-deomail-key|private-(recipient|sender)@/);
  }
  status = 403;
  body = upstreamMessage + 'x'.repeat(17000);
  assert.match((await mail.test('private-recipient@example.com')).error, /HTTP 403/);
});
