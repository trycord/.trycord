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

test('the mobile capture and proof links are available without scripting', () => {
  const html = read(path.join(PUBLIC_DIR, 'home.html'));
  const picture = html.match(/<picture class="workbench-image"[\s\S]*?<\/picture>/);
  assert.ok(picture);
  const match = picture[0].match(/media="\(max-width: 570px\)" srcset="([^"]+)" width="390" height="844"/);
  assert.ok(match);
  assert.ok(fs.statSync(path.join(PUBLIC_DIR, match[1].slice(1))).size > 1000, match[1]);
  assert.match(picture[0], /ember-workspace-preview\.png/);
  assert.match(html, /href="#privacy-title"/);
  assert.match(html, /href="\/install#start"/);
  assert.match(html, /href="\/install#maintenance"/);
  assert.match(html, /href="\/docs#privacy-and-data"/);
});

test('each silent demo provides native controls, a descriptive walkthrough and a close control', () => {
  const html = read(path.join(PUBLIC_DIR, 'home.html'));
  for (const id of ['threads', 'search', 'workspace']) {
    assert.match(html, new RegExp('id="demo-' + id + '-video" aria-describedby="demo-' + id + '-description"'));
    assert.match(html, new RegExp('data-demo-play aria-controls="demo-' + id + '-video"'));
  }
  assert.equal((html.match(/<details class="workbench-transcript"><summary>Read the walkthrough<\/summary>/g) || []).length, 3);
  assert.equal((html.match(/data-demo-close hidden>Close player<\/button>/g) || []).length, 3);
  assert.equal((html.match(/<p class="workbench-demo-duration">\d+ sec · Silent recording<\/p>/g) || []).length, 3);
});
