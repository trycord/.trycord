'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { startInstance, registerUser } = require('../helpers/instance');

test('stages only an accepted password for the same dashboard-managed database', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'trycord-rotate-db-'));
  const configFile = path.join(dir, 'database.json');
  const instance = await startInstance({
    dir, env: { ADMIN_USERNAMES: 'owner', TRYCOD_DB_CONFIG_FILE: configFile, TRYCOD_DB_ENV_ONLY: '0' },
  });
  t.after(() => instance.stop());
  const owner = await registerUser(instance, 'owner');
  const member = await registerUser(instance, 'member');
  const base = '/api/admin/database';
  const next = 'fixture-db-replacement';
  assert.equal((await member.put(base + '/credential', { password: next, __confirm: true })).status, 403);
  assert.equal((await owner.get(base)).data.credentialRotation.allowed, false);
  assert.equal((await owner.put(base + '/credential', { password: next, __confirm: true })).status, 403);

  const config = require('../../src/db/config');
  const db = instance.db;
  const previous = config.saveSaved({
    client: 'mysql', host: 'db.fixture.invalid', port: 3306, name: 'trycord', user: 'trycord', password: 'fixture-db-previous', ssl: true,
  });
  t.mock.method(db, 'liveConfig', () => previous);
  let accepts = false;
  const probe = t.mock.method(config, 'probe', async (options) => {
    assert.deepEqual(options, { ...previous, password: next });
    return { ok: accepts, error: 'fixture internal detail' };
  });
  assert.equal((await owner.get(base)).data.credentialRotation.allowed, true);
  assert.equal((await owner.put(base + '/credential', { password: next })).status, 400);
  assert.equal(probe.mock.callCount(), 0);
  const refused = await owner.put(base + '/credential', { password: next, __confirm: true, host: 'not-used.fixture.invalid' });
  assert.equal(refused.status, 400);
  assert.doesNotMatch(JSON.stringify(refused.data), /fixture internal detail|fixture-db-replacement/);
  assert.equal(config.loadSaved().config.password, previous.password);
  accepts = true;
  const result = await owner.put(base + '/credential', { password: next, __confirm: true });
  assert.equal(result.status, 200);
  assert.equal(result.data.pendingRestart, true);
  assert.equal(result.data.credentialRotation.allowed, false);
  assert.equal(result.headers.get('cache-control'), 'no-store');
  assert.doesNotMatch(JSON.stringify(result.data), /fixture-db-replacement|fixture-db-previous/);
  assert.doesNotMatch(fs.readFileSync(configFile, 'utf8'), /fixture-db-replacement|fixture-db-previous/);
  assert.deepEqual(config.loadSaved().config, { ...previous, password: next });
  assert.equal(db.liveConfig().password, previous.password);
});
