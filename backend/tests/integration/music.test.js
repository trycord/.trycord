'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { startInstance, registerUser } = require('../helpers/instance');
const { detectMusic, MAX_MUSIC_BYTES } = require('../../src/services/music-codec');

function pcm() {
  const size = 16000, bytes = Buffer.alloc(44 + size);
  bytes.write('RIFF', 0); bytes.writeUInt32LE(bytes.length - 8, 4); bytes.write('WAVEfmt ', 8);
  bytes.writeUInt32LE(16, 16); bytes.writeUInt16LE(1, 20); bytes.writeUInt16LE(1, 22);
  bytes.writeUInt32LE(8000, 24); bytes.writeUInt32LE(16000, 28);
  bytes.writeUInt16LE(2, 32); bytes.writeUInt16LE(16, 34); bytes.write('data', 36);
  bytes.writeUInt32LE(size, 40);
  return bytes;
}
function form(bytes, name = 'Track.wav', mime = 'audio/wav') {
  const body = new FormData();
  body.append('file', new Blob([bytes], { type: mime }), name);
  return body;
}

test('music validates the actual audio format instead of MIME or extension claims', () => {
  const wave = pcm();
  assert.equal(detectMusic(wave), 'audio/wav');
  assert.equal(detectMusic(wave.subarray(0, -2)), null);
  const twoFrames = Buffer.alloc(417 * 2);
  Buffer.from([255, 251, 144, 0]).copy(twoFrames);
  Buffer.from([255, 251, 144, 0]).copy(twoFrames, 417);
  assert.equal(detectMusic(twoFrames), 'audio/mpeg');
  assert.equal(detectMusic(twoFrames.subarray(0, 416)), null);
  assert.equal(detectMusic(Buffer.from('<script>void(0)</script>')), null);
  assert.equal(detectMusic(Buffer.alloc(MAX_MUSIC_BYTES + 1)), null);
});

test('music uses authenticated scoped bytes, real manager checks, replace/remove and privacy', async t => {
  const instance = await startInstance();
  t.after(() => instance.stop());
  const owner = await registerUser(instance, 'music_owner');
  const member = await registerUser(instance, 'music_member');
  const outsider = await registerUser(instance, 'music_outsider');
  const { data: place } = await owner.post('/api/servers', { name: 'Audio Scope' });
  assert.equal((await member.post('/api/servers/join/' + place.joinCode, {})).status, 200);
  const channel = '/api/music/channel/' + place.channelId;
  const profile = '/api/music/profile/' + owner.user.id;
  const bytes = pcm();

  assert.deepEqual((await member.get(channel)).data, { track: null, canManage: false });
  assert.equal((await member.put(channel, form(bytes))).status, 403);
  assert.equal((await outsider.get(channel)).status, 404);
  assert.equal((await owner.put(channel, form(Buffer.from('not audio')))).status, 415);
  assert.equal((await owner.put(channel, form(Buffer.alloc(MAX_MUSIC_BYTES + 1)))).status, 413);
  const made = await owner.put(channel, form(bytes, 'Setup.wav', 'text/plain'));
  assert.equal(made.status, 200, JSON.stringify(made.data));
  const revision = made.data.track.revision;
  const audio = channel + '/audio/' + revision;
  assert.equal((await fetch(instance.baseUrl + audio)).status, 401);
  assert.equal((await outsider.get(audio)).status, 404);
  const binary = await fetch(instance.baseUrl + audio, { headers: { Authorization: 'Bearer ' + member.token } });
  assert.equal(binary.status, 200);
  assert.equal(binary.headers.get('Content-Type'), 'audio/wav');
  assert.match(binary.headers.get('Cache-Control'), /no-store/);
  assert.equal(binary.headers.get('X-Content-Type-Options'), 'nosniff');
  assert.deepEqual(Buffer.from(await binary.arrayBuffer()), bytes);
  const next = await owner.put(channel, form(bytes, 'Replacement.wav'));
  assert.notEqual(next.data.track.revision, revision);
  assert.equal((await member.get(audio)).status, 404);
  assert.equal((await member.delete(channel)).status, 403);
  assert.equal((await owner.delete(channel)).status, 204);
  assert.equal((await member.get(channel)).data.track, null);

  assert.equal((await member.put(profile, form(bytes))).status, 403);
  const profileUpload = await owner.put(profile, form(bytes));
  assert.equal(profileUpload.status, 200, JSON.stringify(profileUpload.data));
  const profileAudio = profile + '/audio/' + profileUpload.data.track.revision;
  assert.equal((await member.get(profileAudio)).status, 200);
  assert.equal((await owner.patch('/api/me/privacy', { profileVisibility: 'nobody' })).status, 200);
  assert.equal((await member.get(profile)).status, 404);
  assert.equal((await member.get(profileAudio)).status, 404);
  assert.equal((await owner.get(profileAudio)).status, 200);
  assert.equal((await owner.delete(profile)).status, 204);
  assert.equal((await owner.get(profileAudio)).status, 404);

  const erased = await owner.put(profile, form(bytes));
  assert.equal(erased.status, 200);
  await require('../../src/services/accountDeletion').eraseAccount({ userId: owner.user.id, actorId: owner.user.id });
  assert.equal(await instance.db.get('SELECT owner_id FROM profile_music WHERE owner_id = ?', [owner.user.id]), undefined);
});

test('all bundled ambience presets are distinct MP3s accepted by the upload validator', () => {
  const { readFileSync } = require('node:fs');
  const { join } = require('node:path');
  const tracks = ['ember-room', 'quiet-orbit', 'first-light'].map(name =>
    readFileSync(join(__dirname, '../../../frontend/assets/music', name + '.mp3')));
  for (const track of tracks) {
    assert.equal(detectMusic(track), 'audio/mpeg');
    assert.ok(track.length < 110_000);
  }
  assert.notDeepEqual(tracks[0], tracks[1]);
  assert.notDeepEqual(tracks[1], tracks[2]);
  assert.notDeepEqual(tracks[0], tracks[2]);
});
