'use strict';

const { EventEmitter } = require('node:events');
const https = require('node:https');
const assert = require('node:assert/strict');
const test = require('node:test');
const { apiClient, startInstance, registerUser } = require('../helpers/instance');

test('administrator can atomically activate a hosted mail provider without exposing credentials', async (t) => {
  const instance = await startInstance({ env: { ADMIN_USERNAMES: 'owner' } });
  t.after(() => instance.stop());
  const owner = await registerUser(instance, 'owner');
  const member = await registerUser(instance, 'member');
  assert.equal((await member.get('/api/admin/mail')).status, 403);

  const getMail = () => owner.get('/api/admin/mail');
  const save = (fields) => owner.put('/api/admin/settings', { __confirm: true, ...fields });
  const from = 'Trycord <verified@example.com>';
  assert.equal((await save({ 'mail.mode': 'deomail', 'mail.from': from, 'mail.apiKey': 'generic-only' })).status, 400);
  assert.equal((await getMail()).data.current, 'disabled');
  assert.equal((await save({ 'mail.mode': 'deomail', 'mail.from': from, 'mail.deomailApiKey': 'test-deomail-secret' })).status, 200);
  const read = await getMail();
  assert.equal(read.status, 200);
  assert.equal(read.data.current, 'deomail');
  assert.equal(read.data.status.ready, true);
  assert.deepEqual(read.data.status.secrets['mail.deomailApiKey'], { set: true, readable: true, source: 'instance' });
  assert.equal(JSON.stringify(read.data).includes('test-deomail-secret'), false);
  assert.equal((await apiClient(instance.baseUrl).get('/api/instance')).data.features.email, true);
  assert.equal((await owner.delete('/api/admin/mail/secrets/deomailApiKey')).status, 400);
  assert.equal((await save({ 'mail.mode': 'resend', 'mail.resendApiKey': 'test-resend-secret' })).status, 200);
  assert.equal((await owner.delete('/api/admin/mail/secrets/deomailApiKey')).status, 200);
});

test('the first boot uses the environment provider key and invokes the real test route with a stub upstream', async (t) => {
  const instance = await startInstance({
    env: { ADMIN_USERNAMES: 'owner', MAIL_MODE: 'resend', MAIL_FROM: 'verified@example.com', MAIL_RESEND_API_KEY: 'test-env-secret' },
  });
  t.after(() => instance.stop());
  const requests = [];
  t.mock.method(https, 'request', (endpoint, options, handle) => {
    const req = new EventEmitter();
    req.end = (body) => {
      requests.push({ endpoint, authorization: options.headers.Authorization, body: JSON.parse(body) });
      const res = new EventEmitter();
      res.statusCode = 200;
      handle(res);
      res.emit('data', Buffer.from('{"id":"fixture"}'));
      res.emit('end');
    };
    return req;
  });
  const owner = await registerUser(instance, 'owner');
  const read = await owner.get('/api/admin/mail');
  assert.equal(read.data.current, 'resend');
  assert.equal(read.data.validation.ok, true);
  assert.deepEqual(read.data.status.secrets['mail.resendApiKey'], { set: true, readable: true, source: 'environment' });
  assert.equal(JSON.stringify(read.data).includes('test-env-secret'), false);
  assert.equal((await owner.put('/api/admin/mail/secrets/resendApiKey', { value: 'replacement' })).status, 403);
  const stale = await owner.post('/api/admin/mail/test', { to: 'recipient@example.com', expectedMode: 'deomail' });
  assert.equal(stale.status, 409);
  assert.equal(requests.length, 0);
  const send = await owner.post('/api/admin/mail/test', { to: 'recipient@example.com', expectedMode: 'resend' });
  assert.equal(send.status, 200, JSON.stringify(send.data));
  assert.equal(send.data.delivered, true);
  assert.equal(requests.length, 1);
  assert.equal(requests[0].endpoint, 'https://api.resend.com/emails');
  assert.equal(requests[0].authorization, 'Bearer test-env-secret');
  assert.deepEqual(requests[0].body.to, ['recipient@example.com']);
  const email = 'owner@example.com';
  const verifyRequest = await owner.post('/api/auth/change-email', { newEmail: email, currentPassword: 'correct-horse-battery' });
  assert.equal(verifyRequest.status, 200);
  assert.equal(requests.length, 2);
  assert.deepEqual(requests[1].body.to, [email]);
  const verificationToken = requests[1].body.text.match(/verify-email\/([A-Za-z0-9_-]+)/)?.[1];
  assert.ok(verificationToken);
  assert.equal((await owner.post('/api/auth/verify-email', { token: verificationToken })).status, 200);

  const visitor = apiClient(instance.baseUrl);
  assert.equal((await visitor.post('/api/auth/forgot-password', { email })).status, 200);
  assert.equal(requests.length, 3);
  assert.deepEqual(requests[2].body.to, [email]);
  const resetToken = requests[2].body.text.match(/reset-password\/([A-Za-z0-9_-]+)/)?.[1];
  assert.ok(resetToken);
  assert.equal((await visitor.post('/api/auth/reset-password', { token: resetToken, newPassword: 'a-different-safe-password' })).status, 200);

});
