'use strict';

// Manual, local-only release rehearsal. Point the two environment variables at
// trusted, independently built source trees, never at service or data paths.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { join, resolve, basename } = require('node:path');
const { createHash } = require('node:crypto');
const { makeVerifiedCopy } = require('../../scripts/sqlite-recovery');

const USER = 'genesis_rehearsal';
const PASSWORD = 'correct-horse-battery';
const BASE_MESSAGE = 'before upgrade';
const CANDIDATE_MESSAGE = 'staging-only write after migration';
const MEDIA = Buffer.from([197, 8, 0, 144, 35, 92]);

async function release(variable) {
  assert.ok(process.env[variable], 'set ' + variable + ' to an isolated build tree');
  const root = await fs.realpath(resolve(process.env[variable]));
  const helpers = require(join(root, 'backend/tests/helpers/instance'));
  const apiVersion = require(join(root, 'backend/package.json')).version;
  const sourceIdentity = sha(await fs.readFile(join(root, 'backend/src/db/migrations.js')));
  return { root, ...helpers, apiVersion, sourceIdentity };
}

function sha(bytes) { return createHash('sha256').update(bytes).digest('hex'); }

async function restorePair(source, target) {
  await makeVerifiedCopy(source.db, target.db);
  await fs.cp(source.media, target.media, { recursive: true, force: false, errorOnExist: true });
}

function paths(root, name) {
  return { db: join(root, name + '.sqlite'), media: join(root, name + '-uploads') };
}

async function instance(stageRelease, stage, id, callback) {
  const app = await stageRelease.startInstance({
    jobs: false, publicSite: false, env: {
      TRYCORD_INSTANCE_ID: id, TRYCORD_APP_MOUNT: '/app',
      DB_FILE: stage.db, UPLOAD_DIR: stage.media,
      CONTINUUM_ENABLED: 'off', PUSH_NOTIFICATIONS_ENABLED: 'off',
    },
  });
  try {
    const ready = await fetch(app.baseUrl + '/ready');
    assert.equal(ready.status, 200);
    assert.deepEqual(await ready.json(), { ok: true, instanceId: id });
    const health = await fetch(app.baseUrl + '/api/health');
    assert.equal(health.status, 200);
    const status = await health.json();
    assert.equal(status.version, stageRelease.apiVersion);
    assert.equal(status.client, true);
    assert.equal(status.db, 'ok');

    // Confirm an actual built asset is served by this process, not merely
    // trusting the version string (the tested releases can use the same one).
    const shell = await fetch(app.baseUrl + '/app/');
    assert.equal(shell.status, 200);
    const html = await shell.text();
    const relativeAsset = html.match(/\bsrc="(?:\.\/|\/app\/)?(assets\/[a-zA-Z0-9._-]+\.js)"/)?.[1];
    assert.ok(relativeAsset, 'built app entry asset is referenced in the mounted shell');
    const asset = await fetch(app.baseUrl + '/app/' + relativeAsset);
    assert.equal(asset.status, 200);
    const servedHash = sha(Buffer.from(await asset.arrayBuffer()));
    const localAsset = join(stageRelease.root, 'frontend', 'dist', 'assets', basename(relativeAsset));
    assert.equal(servedHash, sha(await fs.readFile(localAsset)));
    const ledger = await app.db.get('SELECT MAX(version) AS version FROM schema_migrations WHERE status = ?', ['applied']);
    return await callback(app, Number(ledger.version), servedHash);
  } finally { await app.stop(); }
}

async function verify(stageRelease, app, fixture) {
  const api = stageRelease.apiClient(app.baseUrl);
  const login = await api.post('/api/auth/login', { username: USER, password: PASSWORD });
  assert.equal(login.status, 200);
  api.setToken(login.data.token);
  const history = await api.get(fixture.messages);
  assert.equal(history.status, 200);
  const messages = Array.isArray(history.data) ? history.data : history.data.messages;
  const media = await fetch(app.baseUrl + fixture.download, {
    headers: { Authorization: 'Bearer ' + login.data.token },
  });
  assert.equal(media.status, 200);
  assert.deepEqual(Buffer.from(await media.arrayBuffer()), MEDIA);
  return { api, messages: messages.map(row => row.content) };
}

test('migrate a paired SQLite/media snapshot, then roll back with both states kept separate', { timeout: 30000 }, async t => {
  const old = await release('TRYCORD_REHEARSAL_OLD');
  const candidate = await release('TRYCORD_REHEARSAL_NEW');
  assert.notEqual(old.root, candidate.root, 'this requires two distinct source trees');
  assert.notEqual(old.sourceIdentity, candidate.sourceIdentity, 'migration source must differ');
  const previousLedger = Number(process.env.TRYCORD_REHEARSAL_OLD_SCHEMA);
  const nextLedger = Number(process.env.TRYCORD_REHEARSAL_NEW_SCHEMA);
  assert.ok(Number.isInteger(previousLedger) && previousLedger > 0 &&
    Number.isInteger(nextLedger) && nextLedger > previousLedger,
  'supply the expected previous and candidate schema versions');
  const root = await fs.mkdtemp(join(tmpdir(), 'trycord-rollback-fixture-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const baseline = paths(root, 'baseline');
  const frozen = paths(root, 'frozen');
  const upgrade = paths(root, 'upgrade');
  const rollback = paths(root, 'rollback');

  const fixture = await instance(old, baseline, 'rehearsal-previous', async (app, ledger, hash) => {
    assert.equal(ledger, previousLedger);
    const owner = await old.registerUser(app, USER);
    const community = await owner.post('/api/servers', { name: 'Private rehearsal', isPublic: false });
    assert.ok(community.ok);
    const messages = '/api/channels/' + community.data.channelId + '/messages';
    assert.ok((await owner.post(messages, { content: BASE_MESSAGE })).ok);
    const filesPath = '/api/servers/' + community.data.serverId + '/files';
    const data = new FormData();
    data.append('file', new Blob([MEDIA], { type: 'application/octet-stream' }), 'sample.bin');
    const file = await owner.post(filesPath, data);
    assert.equal(file.status, 201);
    const record = { messages, download: filesPath + '/' + file.data.id + '/download', appHash: hash };
    assert.deepEqual((await verify(old, app, record)).messages, [BASE_MESSAGE]);
    return record;
  });
  // Source is stopped, so copies of the DB and media represent the same
  // write-freeze point. Neither candidate nor rollback boots the frozen pair.
  await restorePair(baseline, frozen);
  const frozenDbHash = sha(await fs.readFile(frozen.db));
  await restorePair(frozen, upgrade);

  const candidateHash = await instance(candidate, upgrade, 'rehearsal-candidate', async (app, ledger, hash) => {
    assert.equal(ledger, nextLedger);
    assert.notEqual(hash, fixture.appHash);
    const result = await verify(candidate, app, fixture);
    assert.deepEqual(result.messages, [BASE_MESSAGE]);
    assert.ok((await result.api.post(fixture.messages, { content: CANDIDATE_MESSAGE })).ok);
    return hash;
  });

  // Preserve the migrated candidate with its new write. The prior build
  // starts only on a fresh copy of the exact pre-release pair.
  await restorePair(frozen, rollback);
  await instance(old, rollback, 'rehearsal-rollback', async (app, ledger, hash) => {
    assert.equal(ledger, previousLedger);
    assert.equal(hash, fixture.appHash);
    assert.deepEqual((await verify(old, app, fixture)).messages, [BASE_MESSAGE]);
  });
  assert.equal(sha(await fs.readFile(frozen.db)), frozenDbHash);

  await instance(candidate, upgrade, 'rehearsal-retained-candidate', async (app, ledger, hash) => {
    assert.equal(ledger, nextLedger);
    assert.equal(hash, candidateHash);
    const result = await verify(candidate, app, fixture);
    assert.deepEqual(new Set(result.messages), new Set([BASE_MESSAGE, CANDIDATE_MESSAGE]));
  });
  t.diagnostic('Authenticated message + byte-identical file verified at schema ' +
    previousLedger + ' → ' + nextLedger + ' → ' + previousLedger +
    '; candidate-only write remained in separate schema ' + nextLedger + ' state.');
});
