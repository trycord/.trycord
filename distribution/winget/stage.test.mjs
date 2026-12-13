import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { access, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fetchAsset, prepare, render, stage } from './stage.mjs';

const version = '1.0.0-rc2';
const url = `https://github.com/trycord/.trycord/releases/download/trycord-native-v${version}/Trycord_${version}_x64-setup.exe`;
const bytes = Buffer.from('mock payload, not a signed installer');
const sha256 = createHash('sha256').update(bytes).digest('hex');
const good = {
  config: { version, productName: 'Trycord', identifier: 'dev.trycord.app', bundle: { publisher: 'Trycord' } },
  desktop: { version },
  assetUrl: url,
  sha256,
  signerThumbprint: 'a'.repeat(40),
  allowPrerelease: true
};

async function scratch(t) {
  const dir = await mkdtemp(join(tmpdir(), 'trycord-winget-test-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

test('rejects mismatched product, alternate install mode and unexpected custom template', () => {
  assert.throws(() => prepare({ ...good, desktop: { version: '2.0.0' } }), /metadata must agree/);
  const withNsis = nsis => ({ ...good, config: { ...good.config, bundle: { windows: { nsis } } } });
  assert.throws(() => prepare(withNsis({ installMode: 'perMachine' })), /current-user/);
  assert.throws(() => prepare(withNsis({ template: 'custom.nsi' })), /custom NSIS/);
});

test('rejects unsigned placeholders, previews without explicit consent, and unofficial or transient URLs', () => {
  assert.throws(() => prepare({ ...good, sha256: undefined }), /SHA-256/);
  assert.throws(() => prepare({ ...good, signerThumbprint: 'unknown' }), /thumbprint/);
  assert.throws(() => prepare({ ...good, allowPrerelease: false }), /prerelease/);
  for (const assetUrl of [url + '?token=secret', url.replace('https:', 'http:'),
    url.replace('/trycord/.trycord/', '/other/trycord/'), url.replace('trycord-native-v', 'v'),
    'https://github.com/trycord/.trycord/actions/artifacts/123']) {
    assert.throws(() => prepare({ ...good, assetUrl }), /direct/);
  }
});

test('only follows anonymous HTTPS redirects to GitHub release assets', async t => {
  const dir = await scratch(t);
  const destination = join(dir, 'installer.exe');
  let requests = 0;
  await fetchAsset(url, destination, { fetchImpl: async (target, options) => {
    requests++;
    assert.equal(options.redirect, 'manual');
    assert.equal(options.headers.Authorization, undefined);
    if (target === url) return Response.redirect('https://release-assets.githubusercontent.com/immutable?signature=test');
    return new Response(bytes);
  } });
  assert.equal(requests, 2);
  assert.deepEqual(await readFile(destination), bytes);
  for (const bad of ['http://release-assets.githubusercontent.com/download', 'https://example.com/installer.exe']) {
    await assert.rejects(fetchAsset(url, destination, { fetchImpl: async () => Response.redirect(bad) }), /Unexpected/);
  }
  await assert.rejects(fetchAsset(url, destination, { fetchImpl: async () => new Response('HTML', { headers: { 'Content-Type': 'text/html' } }) }), /did not return a file/);
  await assert.rejects(fetchAsset(url, destination, { fetchImpl: async () => new Response(null, { status: 404 }) }), /HTTP 404/);
});

test('never stages on hash or signature failure and keeps verified stage immutable', async t => {
  const output = await scratch(t);
  const input = prepare(good);
  const download = async (_url, file) => writeFile(file, bytes);
  await assert.rejects(stage({ ...input, sha256: '0'.repeat(64) }, output, {
    download, verify: () => assert.fail('Must hash before signature verification')
  }), /differs/);
  await assert.rejects(stage(input, output, {
    download, verify: () => Promise.reject(new Error('Invalid signature'))
  }), /Invalid signature/);
  await assert.rejects(access(join(output, 'manifests')), { code: 'ENOENT' });

  const dir = await stage(input, output, { download, verify: async (file, checked) => {
    assert.deepEqual(await readFile(file), bytes);
    assert.equal(checked.signerThumbprint, 'A'.repeat(40));
  } });
  assert.equal(dir, join(output, 'manifests', 't', 'Trycord', 'Trycord', version));
  const names = Object.keys(render(input));
  assert.deepEqual((await readdir(dir)).sort(), names.sort());
  const installer = await readFile(join(dir, 'Trycord.Trycord.installer.yaml'), 'utf8');
  assert.match(installer, /InstallerType: nullsoft/);
  assert.match(installer, /Scope: user/);
  assert.match(installer, /Silent: "\/S"/);
  assert.match(installer, /SilentWithProgress: "\/P"/);
  assert.match(installer, new RegExp(input.sha256));
  await assert.rejects(stage(input, output, { download, verify: async () => {} }), { code: 'EEXIST' });
});
