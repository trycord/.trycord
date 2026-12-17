const test = require('node:test');
const assert = require('node:assert/strict');
const { startInstance, registerUser } = require('../helpers/instance');

test('personal spaces are instance-gated and never send hidden widgets to visitors', async (t) => {
  const instance = await startInstance({ env: { ADMIN_USERNAMES: 'space_admin' } });
  t.after(() => instance.stop());
  const admin = await registerUser(instance, 'space_admin');
  const owner = await registerUser(instance, 'space_owner');
  const friend = await registerUser(instance, 'space_friend');
  const visitor = await registerUser(instance, 'space_visitor');
  const profile = '/api/users/' + owner.user.id;
  const publish = '/api/users/me/personal-space';
  const cfg = { version: 1, layout: 'grid', palette: 'cinder', widgets: [
    { id: 'public', title: 'Visitor text', kind: 'text', content: 'visible', audience: 'public' },
    { id: 'friend', title: 'Friends text', kind: 'text', content: 'friends secret', audience: 'friends' },
    { id: 'private', title: 'Private text', kind: 'text', content: 'owner secret', audience: 'private' },
  ] };
  assert.equal((await owner.put(publish, cfg)).status, 403);
  assert.equal((await visitor.get(profile)).data.personalSpace, undefined);
  assert.equal((await admin.put('/api/admin/settings', {'features.personalSpaces': true})).status, 200);
  assert.equal((await owner.patch('/api/users/me', { bio: 'Legacy bio', decoration: 'ember' })).status, 200);
  for (const widget of [
    { ...cfg.widgets[0], audience: 'community' },
    { ...cfg.widgets[0], kind: 'link', content: 'javascript:alert(1)' },
    { ...cfg.widgets[0], kind: 'link', content: 'https://owner:password@example.invalid' },
    { ...cfg.widgets[0], script: 'bad' },
  ]) assert.equal((await owner.put(publish, { ...cfg, widgets: [widget] })).status, 400);
  assert.equal((await owner.put(publish, { ...cfg, widgets: [...cfg.widgets, cfg.widgets[0]] })).status, 400);
  assert.equal((await owner.put(publish, cfg)).status, 200);

  const self = (await owner.get('/api/users/me')).data;
  assert.deepEqual(self.personalSpace, cfg);
  assert.equal(self.bio,'Legacy bio');
  assert.equal(self.decoration,'ember');
  const visible = (await visitor.get(profile));
  assert.equal(visible.headers.get('Cache-Control'), 'private, no-store');
  assert.deepEqual(visible.data.personalSpace.widgets.map(widget => widget.id), ['public']);
  assert.ok(!JSON.stringify(visible.data).includes('secret'));
  assert.ok(!Object.hasOwn(visible.data.personalSpace.widgets[0], 'audience'));

  const sent = await owner.post('/api/friends/requests', { userId: friend.user.id });
  assert.equal((await friend.post('/api/friends/requests/' + sent.data.id + '/accept')).status, 200);
  assert.deepEqual((await friend.get(profile)).data.personalSpace.widgets.map(widget => widget.id), ['public','friend']);
  assert.equal((await owner.patch('/api/me/privacy', { profileVisibility: 'nobody' })).status, 200);
  assert.equal((await friend.get(profile)).status, 403);
  assert.equal((await owner.patch('/api/me/privacy', { profileVisibility: 'anyone' })).status, 200);
  assert.equal((await admin.put('/api/admin/settings', {'features.personalSpaces': false})).status, 200);
  assert.equal((await owner.put(publish, cfg)).status, 403);
  assert.equal((await owner.get('/api/users/me')).data.personalSpace, undefined);
  assert.equal((await admin.put('/api/admin/settings', {'features.personalSpaces': true})).status, 200);
  assert.deepEqual((await owner.get('/api/users/me')).data.personalSpace, cfg);
  assert.deepEqual((await owner.get('/api/me/export')).data.data.account.profile_space, cfg);
});
