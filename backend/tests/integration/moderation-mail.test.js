'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { startInstance, registerUser, apiClient } = require('../helpers/instance');

test('verified accounts receive durable warning, suspension, and ban emails through the configured provider', async t => {
  const captured = [];
  const sink = http.createServer((req, res) => {
    let raw = '';
    req.setEncoding('utf8');
    req.on('data', chunk => { raw += chunk; });
    req.on('end', () => {
      captured.push(JSON.parse(raw));
      res.writeHead(200, { 'Content-Type': 'application/json' }).end('{"id":"fixture-delivery"}');
    });
  });
  await new Promise(resolve => sink.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => sink.close(resolve)));
  const instance = await startInstance({
    jobs: true,
    env: {
      ADMIN_USERNAMES: 'staffer', CLIENT_URL: 'https://chat.example/app',
      MAIL_MODE: 'api', MAIL_API_ENDPOINT: 'http://127.0.0.1:' + sink.address().port,
      MAIL_API_KEY: 'fixture-key', MAIL_FROM: 'notices@trycord.example',
    },
  });
  t.after(() => instance.stop());
  const staff = await registerUser(instance, 'staffer');
  const visitor = apiClient(instance.baseUrl);
  const actions = [
    { type: 'WARNING', subject: 'warning' },
    { type: 'SUSPENSION', subject: 'suspension', expiresInHours: 24 },
    { type: 'ACCOUNT_BAN', subject: 'ban', confirm: true },
  ];
  const bySubject = new Map();
  for (const { type, subject, ...extras } of actions) {
    const member = await registerUser(instance, 'member_' + subject);
    const recipient = subject + '@trycord.example';
    await instance.db.run('UPDATE users SET email = ?, email_verified_at = ? WHERE id = ?',
      [recipient, new Date().toISOString(), member.user.id]);
    const decision = await staff.post('/api/admin/users/' + member.user.id + '/enforce',
      { actionType: type, reason: 'Internal reason for fixture only', ...extras });
    assert.equal(decision.status, 200);
    bySubject.set(subject, { recipient, id: decision.data.id });
  }
  const guest = await registerUser(instance, 'unverified');
  await instance.db.run('UPDATE users SET email = ? WHERE id = ?', ['unverified@trycord.example', guest.user.id]);
  const unverified = await staff.post('/api/admin/users/' + guest.user.id + '/enforce',
    { actionType: 'WARNING', reason: 'Unverified fixture' });
  assert.equal(unverified.status, 200);
  assert.equal(await instance.db.get('SELECT id FROM jobs WHERE id = ?', [unverified.data.id]), undefined);

  const deadline = Date.now() + 8_000;
  while (captured.length < 3 && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 100));
  assert.equal(captured.length, 3);
  for (const message of captured) {
    const leaf = message.subject.split(' ').pop();
    const expected = bySubject.get(leaf);
    assert.ok(expected);
    assert.equal(message.to, expected.recipient);
    assert.match(message.text, /Think we got it wrong\? Submit an appeal ticket\./);
    assert.ok(message.html.includes('https://chat.example/app/support/tickets#appeal=' + expected.id));
    assert.ok(!JSON.stringify(message).includes('Internal reason'));
    if (leaf === 'suspension') assert.match(message.text, /expires .* UTC/);
    const job = await instance.db.get('SELECT kind, payload FROM jobs WHERE id = ?', [expected.id]);
    assert.equal(job.kind, 'moderation_action_email');
    assert.ok(!job.payload.includes(expected.recipient));
  }

  const ban = bySubject.get('ban');
  const appeal = await visitor.post('/api/appeals', { actionId: ban.id, reason: 'Please review this test action.' });
  assert.equal(appeal.status, 201);
  assert.equal((await visitor.get('/api/appeals/mine')).status, 401);

  const off = await staff.put('/api/admin/settings', { 'mail.moderationNotices': false });
  assert.equal(off.status, 200);
  const target = await instance.db.get('SELECT id FROM users WHERE username = ?', ['member_warning']);
  const noEmail = await staff.post('/api/admin/users/' + target.id + '/enforce',
    { actionType: 'WARNING', reason: 'Email-toggle fixture' });
  assert.equal(noEmail.status, 200);
  assert.equal(await instance.db.get('SELECT id FROM jobs WHERE id = ?', [noEmail.data.id]), undefined);
  assert.equal(captured.length, 3);
});
