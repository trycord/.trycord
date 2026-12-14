const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../../..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const json = file => JSON.parse(read(file));

test('shipping Trycord product packages and native metadata use the same release version', () => {
  const version = json('backend/package.json').version;
  assert.match(version, /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/);
  for (const dir of ['backend', 'trycord-desktop', 'native/tauri']) {
    assert.equal(json(dir + '/package.json').version, version, dir);
    const lock = json(dir + '/package-lock.json');
    assert.equal(lock.version, version, dir);
    assert.equal(lock.packages[''].version, version, dir);
  }
  assert.equal(json('native/tauri/src-tauri/tauri.conf.json').version, version);
  const crate = /\[package\]\s*name\s*=\s*"([^"]+)"\s*version\s*=\s*"([^"]+)"/.exec(read('native/tauri/src-tauri/Cargo.toml'));
  assert.ok(crate);
  assert.equal(crate[2], version);
  const lock = read('native/tauri/src-tauri/Cargo.lock')
    .split('[[package]]').find(block => block.includes('name = "' + crate[1] + '"'));
  assert.ok(lock);
  assert.ok(lock.includes('version = "' + version + '"'));
});
