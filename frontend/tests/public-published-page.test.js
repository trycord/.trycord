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

test('only the exact passive custom HTML iframe wrapper can enter the public page', async () => {
  const {createRequire} = await import('node:module');
  const {render: renderBlock} = createRequire(import.meta.url)('../../backend/src/services/customPageHtml.js');
  const markup=renderBlock({type:'custom-html', html:'<h2>Custom cards</h2>',css:'h2{color:var(--tc-brand)}',height:400});
  const good=await render(markup);
  assert.equal(good.window.document.querySelector('article iframe').getAttribute('sandbox'),'allow-popups allow-popups-to-escape-sandbox');
  good.window.close();
  for(const unsafe of [markup.replace('allow-popups allow-popups-to-escape-sandbox','allow-scripts allow-same-origin'),markup.replace('srcdoc="','onload="alert(1)" srcdoc="'),markup.replace('default-src','invalid-directive')]){
    const dom=await render(unsafe);
    assert.equal(dom.window.document.querySelector('article iframe'),null);
    dom.window.close();
  }
});
