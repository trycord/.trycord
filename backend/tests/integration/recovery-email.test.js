'use strict';

const { EventEmitter } = require('node:events');
const https = require('node:https');
const assert = require('node:assert/strict');
const test = require('node:test');
const { apiClient, startInstance, registerUser } = require('../helpers/instance');

test('recovery email requires password and inbox verification and stays private', async (t) => {
  const instance = await startInstance({
    env: { MAIL_MODE: 'resend', MAIL_FROM: 'verified@example.com', MAIL_RESEND_API_KEY: 'synthetic-mail-key' },
  });
  t.after(() => instance.stop());
  const sink = [];
  let refuse = false;
  t.mock.method(https, 'request', (endpoint, _options, handle) => {
    assert.equal(endpoint, 'https://api.resend.com/emails');
    const req = new EventEmitter();
    req.end = (body) => {
      sink.push(JSON.parse(body));
      const res = new EventEmitter();
      res.statusCode = refuse ? 429 : 200;
      res.destroy = () => {};
      handle(res);
      if (!refuse) {
        res.emit('data', Buffer.from('{"id":"fixture"}'));
        res.emit('end');
      }
    };
    return req;
  });

  const visitor = apiClient(instance.baseUrl);
  const owner = await registerUser(instance, 'owner');
  const currentPassword = 'correct-horse-battery';
  const firstEmail = 'first@example.com';
  const secondEmail = 'second@example.com';
  const read = async () => (await owner.get('/api/users/me')).data;
  const change = (newEmail, password = currentPassword) => owner.post('/api/auth/change-email', { newEmail, currentPassword: password });
  const consume = (mail) => {
    const token = mail.text.match(/verify-email\/([a-f0-9]+)/)?.[1];
    assert.ok(token);
    return visitor.post('/api/auth/verify-email', { token });
  };
  assert.equal((await read()).email, null);
  assert.equal((await visitor.post('/api/auth/change-email', { currentPassword, newEmail: firstEmail })).status, 401);
  assert.equal((await change(firstEmail, 'incorrect-password')).status, 400);
  assert.equal((await owner.post('/api/auth/verify-email/resend', { email: firstEmail })).status, 400);
  assert.equal(sink.length, 0);

  assert.equal((await change(firstEmail)).status, 200);
  assert.equal(sink[0].to[0], firstEmail);
  assert.equal((await read()).email, null);
  assert.equal((await consume(sink[0])).status, 200);
  assert.equal((await consume(sink[0])).status, 401);
  assert.deepEqual([(await read()).email, (await read()).emailVerified], [firstEmail, true]);

  await visitor.post('/api/auth/forgot-password', { email: firstEmail });
  const reset = sink[1].text.match(/reset-password\/([a-f0-9]+)/)?.[1];
  assert.ok(reset);
  refuse = true;
  const failed = await change(secondEmail);
  assert.equal(failed.status, 503);
  assert.equal(failed.data.error.code, 'MAIL_UNAVAILABLE');
  assert.equal((await consume(sink[2])).status, 401, 'failed submissions cannot leave a usable token');
  assert.equal((await read()).email, firstEmail);
  refuse = false;
  assert.equal((await change(secondEmail)).status, 200);
  assert.deepEqual([(await read()).email, (await read()).emailVerified], [firstEmail, true]);
  assert.equal((await consume(sink[3])).status, 200);
  assert.deepEqual([(await read()).email, (await read()).emailVerified], [secondEmail, true]);
  assert.equal((await visitor.post('/api/auth/reset-password', { token: reset, newPassword: 'a-different-safe-password' })).status, 401);
  const reader = await registerUser(instance, 'reader');
  const publicProfile = await reader.get('/api/users/' + owner.user.id);
  assert.equal(publicProfile.status, 200);
  assert.equal(Object.hasOwn(publicProfile.data, 'email'), false);
  assert.equal(Object.hasOwn(publicProfile.data, 'emailVerified'), false);
});

test('the legacy resend can only verify the recorded unverified address', async (t) => {
  const instance = await startInstance({ env: { MAIL_MODE: 'resend', MAIL_FROM: 'verified@example.com', MAIL_RESEND_API_KEY: 'synthetic-mail-key' } });
  t.after(() => instance.stop());
  const sent = [];
  t.mock.method(https, 'request', (_endpoint, _options, handle) => {
    const req = new EventEmitter();
    req.end = (body) => {
      sent.push(JSON.parse(body));
      const res = new EventEmitter();
      res.statusCode = 200;
      handle(res);
      res.emit('data', Buffer.from('{"id":"fixture"}'));
      res.emit('end');
    };
    return req;
  });
  const owner = await registerUser(instance, 'owner', { email: 'registered@example.com' });
  assert.equal((await owner.post('/api/auth/verify-email/resend', { email: 'another@example.com' })).status, 400);
  assert.equal((await owner.post('/api/auth/verify-email/resend', {})).status, 200);
  assert.ok(sent.length >= 1);
  assert.ok(sent.every(message => message.to[0] === 'registered@example.com'));
});

test('no mail transport produces a real failure instead of a success', async (t) => {
  const instance = await startInstance();
  t.after(() => instance.stop());
  const owner = await registerUser(instance, 'owner');
  const response = await owner.post('/api/auth/change-email', { currentPassword: 'correct-horse-battery', newEmail: 'not-set@example.com' });
  assert.equal(response.status, 503);
  assert.equal((await owner.get('/api/users/me')).data.email, null);
});
