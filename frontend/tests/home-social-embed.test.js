import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
const home = readFileSync(new URL('../../public/home.html', import.meta.url), 'utf8');
const head = home.split('</head>')[0];
const raw = head.match(/<script id="discord:component-embed" type="application\/json">([\s\S]*?)<\/script>/)?.[1];
test('homepage exposes one Discord container in crawler-readable HTML within payload limits', () => {
  assert.ok(raw);
  assert.equal((home.match(/id="discord:component-embed"/g) || []).length, 1);
  assert.ok(Buffer.byteLength(raw, 'utf8') <= 3000);
  const json = JSON.parse(raw);
  assert.deepEqual(Object.keys(json), ['component']);
  assert.equal(json.component.type, 17);
  assert.equal(json.component.accent_color, 0xff4d24);
  const components = json.component.components;
  assert.deepEqual(components.map(c => c.type), [12, 9, 10, 14, 1]);
  const banner = components[0].items[0];
  assert.equal(banner.media.url, 'https://trycord.dev/media/trycord-social-card.png');
  assert.ok(banner.description);
  assert.equal(components[1].accessory.media.url, 'https://trycord.dev/assets/trycord-assets/app/trycord-pwa-512.png');
  assert.ok(existsSync(new URL('../../public/media/trycord-social-card.png', import.meta.url)));
  assert.ok(existsSync(new URL('../assets/trycord-assets/app/trycord-pwa-512.png', import.meta.url)));
  const buttons = components[4].components;
  assert.equal(buttons.length, 4);
  for (const [b, url] of buttons.map((b,i) => [b, ['https://trycord.dev/app/','https://trycord.dev/install','https://trycord.dev/docs','https://github.com/trycord/.trycord'][i]])) {
    assert.equal(b.type, 2);
    assert.equal(b.style, 5);
    assert.equal(b.url, url);
    assert.ok(b.label);
    assert.deepEqual(Object.keys(b).sort(), ['label','style','type','url']);
  }
});
test('standard social preview uses the same public banner and canonical homepage', () => {
  for (const tag of ['og:title','og:description','og:image','og:url','og:type']) {
    assert.equal((head.match(new RegExp('property="' + tag + '"', 'g')) || []).length, 1);
  }
  assert.match(head, /property="og:image" content="https:\/\/trycord\.dev\/media\/trycord-social-card\.png"/);
  assert.match(head, /property="og:url" content="https:\/\/trycord\.dev\/"[^>]*>/);
  assert.match(head, /name="twitter:card" content="summary_large_image"/);
});
