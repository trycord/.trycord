import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
const frontend = fileURLToPath(new URL('../', import.meta.url));
const asset = path.join(frontend, 'assets', 'trycord-assets', 'app');

function png(file, size) {
  const bytes = fs.readFileSync(file);
  assert.equal(bytes.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', file);
  assert.equal(bytes.readUInt32BE(16), size, file);
  assert.equal(bytes.readUInt32BE(20), size, file);
  return bytes;
}

test('modern and legacy manifests expose matching maskable and ordinary PNG icons', () => {
  for (const file of [path.join(frontend, 'app.webmanifest'), path.join(asset, 'site.webmanifest')]) {
    const manifest = JSON.parse(fs.readFileSync(file, 'utf8'));
    assert.equal(manifest.display, 'standalone');
    for (const [purpose, size] of [['any', 192], ['any', 512], ['maskable', 512]]) {
      const match = manifest.icons.find(icon => icon.purpose === purpose && icon.sizes === size + 'x' + size);
      assert.ok(match, file + ' ' + purpose + ' ' + size);
      assert.equal(match.type, 'image/png');
      const data = png(path.resolve(path.dirname(file), match.src), size);
      if (purpose === 'maskable') assert.equal(data[25], 2, 'maskable tile must be opaque RGB');
    }
  }
  const manifest = JSON.parse(fs.readFileSync(path.join(frontend, 'app.webmanifest'), 'utf8'));
  assert.equal(manifest.id, './home');
  assert.equal(manifest.start_url, './home');
  assert.equal(manifest.scope, './');
});

test('Apple and generic browser fallbacks use the branded web icon without invalidating old URLs', () => {
  const apple = png(path.join(asset, 'trycord-touch-180.png'), 180);
  assert.equal(apple[25], 2, 'iOS should apply its own mask to a full-bleed tile');
  assert.deepEqual(apple, png(path.join(asset,'trycord-apple-touch-icon.png'), 180));
  const ico = fs.readFileSync(path.join(asset, 'trycord-web-favicon.ico'));
  assert.equal(ico.readUInt16LE(2), 1);
  const sizes = Array.from({length: ico.readUInt16LE(4)}, (_, i) => ico[6 + 16 * i]);
  for (const size of [16, 32, 48, 64]) assert.ok(sizes.includes(size), 'favicon missing ' + size);
});
