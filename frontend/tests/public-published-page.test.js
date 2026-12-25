import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';

const site = readFileSync(new URL('../../public/js/site.js', import.meta.url), 'utf8');
async function render(html) {
  const dom = new JSDOM('<body><nav class="toc"></nav><article class="prose"><!-- page:begin --><h2>Fallback policy</h2><!-- page:end --></article><footer>Footer</footer></body>', {
    url: 'https://site.test/privacy', runScripts: 'outside-only',
  });
  const w = dom.window;
  w.TrycordApi = { apiBase: async () => 'https://api.test', publishedPage: async route => {
    assert.equal(route, 'privacy'); return { html };
  }};
  w.eval(site);
  await new Promise(resolve => setTimeout(resolve, 10));
  return dom;
}
test('static public page shows the API published content and rebuilds its navigation', async () => {
  const dom = await render('<h2>Published policy</h2><p>Operator: Real name</p>');
  try {
    assert.match(dom.window.document.querySelector('article').textContent, /Published policy/);
    assert.doesNotMatch(dom.window.document.querySelector('article').textContent, /Fallback policy/);
    assert.equal(dom.window.document.querySelector('.toc a').textContent, 'Published policy');
    assert.equal(dom.window.document.querySelector('footer').textContent, 'Footer');
  } finally { dom.window.close(); }
});
test('unpublished and unsafe responses keep the static fallback', async () => {
  for (const html of [null, '<p><img src="https://example.test/x" onerror="alert(1)"></p>', '<a href="javascript:alert(1)">bad</a>']) {
    const dom = await render(html);
    try {
      assert.match(dom.window.document.querySelector('article').textContent, /Fallback policy/);
      assert.equal(dom.window.document.querySelector('.toc a').textContent, 'Fallback policy');
    } finally { dom.window.close(); }
  }
});
