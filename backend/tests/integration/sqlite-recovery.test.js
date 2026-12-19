'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { startInstance, apiClient, registerUser } = require('../helpers/instance');
const { makeVerifiedCopy } = require('../../scripts/sqlite-recovery');

test('a disconnected restore preserves private messages, file bytes and access rules', async t => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'trycord-restore-drill-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const snapshot = path.join(dir, 'snapshot.sqlite');
  const recovered = path.join(dir, 'restored.sqlite');
  const original = await startInstance({ jobs: false });
  const mediaSnapshot = path.join(dir, 'snapshot-uploads');
  const mediaRestored = path.join(dir, 'restored-uploads');
  const mediaBytes = Buffer.from([0, 7, 42, 127, 128, 255]);
  let channel;
  let downloadPath;
  try {
    const owner = await registerUser(original, 'restore_owner');
    await registerUser(original, 'restore_nonmember');
    const community = await owner.post('/api/servers', { name: 'Restore drill', isPublic: false });
    assert.ok(community.ok, JSON.stringify(community.data));
    channel = community.data.channelId;
    const message = await owner.post('/api/channels/' + channel + '/messages', { content: 'Recovered message' });
    assert.ok(message.ok, JSON.stringify(message.data));
    const form = new FormData();
    form.append('file', new Blob([mediaBytes], { type: 'application/octet-stream' }), 'fixture.bin');
    const upload = await owner.post('/api/servers/' + community.data.serverId + '/files', form);
    assert.equal(upload.status, 201, JSON.stringify(upload.data));
    assert.ok(upload.data.id);
    downloadPath = '/api/servers/' + community.data.serverId + '/files/' + upload.data.id + '/download';

    // Disconnected fixture: jobs off, known callers, no concurrent writers
    // during the two copies. This is not a live atomic DB + uploads backup.
    await makeVerifiedCopy(path.join(original.dir, 'instance.db'), snapshot);
    await fs.cp(path.join(original.dir, 'uploads'), mediaSnapshot, { recursive: true, errorOnExist: true, force: false });
  } finally { await original.stop(); }
  const cli = path.resolve(__dirname, '../../scripts/sqlite-recovery.js');
  const restore = (...args) => execFileSync(process.execPath, [cli, 'restore-to-new', snapshot, recovered, ...args],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  const reader = new (require('better-sqlite3'))(snapshot, { readonly: true });
  let schema;
  try { schema = reader.prepare('SELECT max(version) AS version FROM schema_migrations').get().version; }
  finally { reader.close(); }
  assert.throws(() => restore('--expected-schema', String(schema + 1)), /does not match/);
  await assert.rejects(fs.access(recovered), { code: 'ENOENT' });
  assert.equal(JSON.parse(restore('--expected-schema', String(schema))).schemaVersion, schema);
  await fs.cp(mediaSnapshot, mediaRestored, { recursive: true, errorOnExist: true, force: false });
  // Prove the restored instance cannot fall back to either source.
  await fs.rm(mediaSnapshot, { recursive: true });
  await fs.unlink(snapshot);
  const restored = await startInstance({ jobs: false, env: { DB_FILE: recovered, UPLOAD_DIR: mediaRestored } });
  try {
    const api = apiClient(restored.baseUrl);
    const ready = await api.get('/ready');
    assert.equal(ready.status, 200);
    const login = await api.post('/api/auth/login', { username: 'restore_owner', password: 'correct-horse-battery' });
    assert.ok(login.ok, JSON.stringify(login.data));
    api.setToken(login.data.token);
    const history = await api.get('/api/channels/' + channel + '/messages');
    assert.ok(history.ok, JSON.stringify(history.data));
    const messages = Array.isArray(history.data) ? history.data : history.data.messages;
    assert.ok(messages.some(row => row.content === 'Recovered message'));

    const response = await fetch(restored.baseUrl + downloadPath, {
      headers: { Authorization: 'Bearer ' + login.data.token },
    });
    assert.equal(response.status, 200);
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), mediaBytes);

    const outsider = apiClient(restored.baseUrl);
    const outsiderLogin = await outsider.post('/api/auth/login', {
      username: 'restore_nonmember', password: 'correct-horse-battery',
    });
    assert.equal(outsiderLogin.status, 200);
    outsider.setToken(outsiderLogin.data.token);
    const denied = await outsider.get(downloadPath);
    // Private route may hide existence with 404, rather than disclose it.
    assert.ok([403, 404].includes(denied.status), 'authenticated non-member cannot download, got ' + denied.status);
  } finally { await restored.stop(); }
});
