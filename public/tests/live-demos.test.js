'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { PUBLIC_DIR, read } = require('./helpers');

test('each live demo has a local poster, a direct link and no eager media source', () => {
  const html = read(path.join(PUBLIC_DIR, 'home.html'));
  const root = html.match(/<section class="wrap workbench-demos"[\s\S]*?<\/section>/);
  assert.ok(root, 'missing demos section');
  const blocks = [...root[0].matchAll(/<article\b[^>]*data-video-src="([^"]+)"[\s\S]*?<\/article>/g)];
  assert.equal(blocks.length, 3);
  for (const [markup, videoPath] of blocks) {
    const video = markup.match(/<video\b[^>]*>/);
    assert.ok(video);
    assert.match(video[0], /preload="none"\s+playsinline/);
    assert.doesNotMatch(video[0], /\b(?:src|autoplay)\b/);
    const poster = video[0].match(/poster="([^"]+)"/);
    assert.ok(poster);
    assert.ok(markup.includes('href="' + videoPath + '"'), 'no fallback link');
    for (const target of [videoPath, poster[1]]) {
      assert.match(target, /^\/media\/demos\/[^/]+\.(?:mp4|webp)$/);
      assert.ok(fs.statSync(path.join(PUBLIC_DIR, target.slice(1))).size > 1000, target);
    }
  }
});
