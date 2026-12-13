'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { PUBLIC_DIR, read } = require('./helpers');

function main(file) {
  return read(path.join(PUBLIC_DIR, file + '.html')).match(/<main\b[^>]*>[\s\S]*?<\/main>/)?.[0] || '';
}

test('the client page has two real, separate mount-aware entry points', () => {
  const page = main('download');
  assert.match(page, /href="\/app\/" data-app-link><span>Open the web app/);
  assert.match(page, /href="\/app\/mobile\/" data-app-link="mobile\/">\s*<span>Open mobile web/);
  assert.match(page, /github\.com\/trycord\/\.trycord\/releases/);
  assert.doesNotMatch(page, /href="\/app\/"[^>]*>\s*<span>Open mobile web/);
});

test('refreshed guides preserve existing stable anchors and directory controls', () => {
  for (const id of ['moderation', 'files']) assert.match(main('features'), new RegExp('id="' + id + '"'));
  for (const id of ['getting-started', 'your-community', 'privacy-and-data', 'operating-trycord', 'developers', 'get-help']) {
    assert.match(main('documentation'), new RegExp('id="' + id + '"'));
  }
  assert.match(main('communities'), /data-dir-search[\s\S]*data-dir-results[\s\S]*data-dir-preview/);
  assert.match(main('instances'), /data-instance-list[\s\S]*data-instance-detail/);
});

test('the public product guide distinguishes instance-specific capabilities and source changes', () => {
  assert.match(main('features'), /Depends on your instance/);
  assert.match(main('features'), /On instances that support bot install links/);
  assert.match(main('changelog'), /Your instance may be running a different build/);
  assert.doesNotMatch(main('changelog'), /the phone answers every address/i);
});
