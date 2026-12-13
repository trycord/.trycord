import { after, test } from 'node:test';
import { strict as assert } from 'node:assert';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { feedUrl, installerName, makeFeed } from './windows-feed.mjs';

const version = '1.0.0-rc3';
const temp = mkdtempSync(join(tmpdir(), 'trycord-update-test-'));
after(() => rmSync(temp, { force: true, recursive: true }));
const tauri = fileURLToPath(new URL('../node_modules/@tauri-apps/cli/tauri.js', import.meta.url));
const run = (...args) => execFileSync(process.execPath, [tauri, 'signer', ...args], { stdio: 'ignore' });
const keyPath = join(temp, 'key');
const file = join(temp, installerName(version));
const installer = Buffer.from('Test-only installer bytes.');
const password = 'test-fixture-only';
writeFileSync(file, installer);
run('generate', '--ci', '--password', password, '--write-keys', keyPath);
run('sign', '--private-key-path', keyPath, '--password', password, '--app-version', version, file);
const signature = readFileSync(`${file}.sig`, 'utf8');
const publicKey = readFileSync(`${keyPath}.pub`, 'utf8');
const fixture = { version, signature, publicKey, date: new Date('2026-12-13T00:00:00Z'), installer };

test('genuine Tauri-signed version resolves to the exact public installer asset', () => {
  const feed = makeFeed(fixture);
  assert.deepEqual(Object.keys(feed.platforms), ['windows-x86_64']);
  assert.equal(feed.platforms['windows-x86_64'].url,
    'https://github.com/trycord/.trycord/releases/download/trycord-native-v1.0.0-rc3/Trycord_1.0.0-rc3_x64-setup.exe');
  assert.equal(feed.platforms['windows-x86_64'].signature, signature.trim());
  assert.equal(feed.pub_date, '2026-12-13T00:00:00.000Z');
  assert.match(feedUrl, /trycord-windows-updates\/windows-x86_64\.json$/);
});

test('rejects altered installer bytes and older installers relabeled as newer versions', () => {
  assert.throws(() => makeFeed({ ...fixture, installer: Buffer.from('different bits') }), /did not verify/);
  assert.throws(() => makeFeed({ ...fixture, version: '1.0.0' }), /expected product version/);
  const tampered = Buffer.from(Buffer.from(signature.trim(), 'base64').toString('utf8')
    .replace('version:1.0.0-rc3', 'version:1.0.0')).toString('base64');
  assert.throws(() => makeFeed({ ...fixture, version: '1.0.0', signature: tampered }), /did not verify/);
});

test('rejects signer substitution and paths embedded in version values', () => {
  const wrongKey = join(temp, 'other');
  run('generate', '--ci', '--password', password, '--write-keys', wrongKey);
  assert.throws(() => makeFeed({ ...fixture, publicKey: readFileSync(`${wrongKey}.pub`, 'utf8') }), /key format or ID/);
  assert.throws(() => makeFeed({ ...fixture, version: '../main' }), /product version/);
});
