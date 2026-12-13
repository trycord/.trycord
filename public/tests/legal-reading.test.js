'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');

test('each policy uses the shared reading layout without moving editable text into navigation', () => {
  const policies = ['terms', 'privacy', 'instances-terms', 'cookies', 'guidelines',
    'community-guidelines', 'federation-policy', 'licenses', 'security', 'trust-and-safety'];
  for (const page of policies) {
    const html = fs.readFileSync(path.join(root, page + '.html'), 'utf8');
    assert.match(html, /<body class="ember-legal">/, page);
    assert.match(html, /href="\/css\/legal-reading.css"/, page);
    assert.match(html, /<details class="legal-sidebar" hidden open>[\s\S]*?<nav class="toc" aria-label="On this page">/, page);
    assert.match(html, /<article class="prose legal-article">[\s\S]*?<\/article>/, page);
    if (html.includes('<!-- page:begin -->')) {
      const editable = html.split('<!-- page:begin -->')[1].split('<!-- page:end -->')[0];
      assert.doesNotMatch(editable, /legal-sidebar|legal-related/, page);
      assert.match(editable, /<h2>/, page);
    }
    assert.match(html, /<nav class="legal-related" aria-label="Related policies">/, page);
  }
});
