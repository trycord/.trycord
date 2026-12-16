'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { PUBLIC_DIR, read } = require('./helpers');

test('tour chapters pair with local captures and remain readable without JavaScript', () => {
  const html = read(path.join(PUBLIC_DIR, 'home.html'));
  const markup = html.slice(html.indexOf('data-public-tour>'), html.indexOf('id="demos"'));
  for (const [id, file] of [['chat', 'group-chat'], ['voice', 'voice'], ['host', 'self-host']]) {
    assert.match(markup, new RegExp('id="tour-' + id + '-tab" data-tour-tab aria-controls="tour-' + id + '"'));
    assert.match(markup, new RegExp('<section id="tour-' + id + '" class="public-tour-panel" data-tour-panel aria-labelledby="tour-' + id + '-title">'));
    assert.match(markup, new RegExp('/media/tour/' + file + '\\.webp" width="\\d+" height="\\d+" loading="lazy" decoding="async" alt="[^"]+"'));
    assert.ok(fs.statSync(path.join(PUBLIC_DIR, 'media/tour', file + '.webp')).size > 1000);
  }
  assert.match(markup, /<div class="public-tour-tabs" hidden aria-label="Tour chapters">/);
  assert.match(html, /<script defer src="\/js\/public-tour\.js"><\/script>/);
  assert.equal((markup.match(/<h3 /g) || []).length, 3);
  assert.doesNotMatch(markup, /autoplay|<video/);
});


test('the homepage glow is decorative and animates only for visitors who allow motion', () => {
  const html = read(path.join(PUBLIC_DIR, 'home.html'));
  const css = read(path.join(PUBLIC_DIR, 'css/public-ground.css'));
  assert.match(html, /<div class="home-ember-glow" aria-hidden="true"><\/div>/);
  assert.match(css, /--home-ember: #FF4D24/);
  assert.match(css, /--home-ember-edge: #E87359/);
  assert.match(css, /--home-ember-soft: #E3907D/);
  const animation = css.slice(css.indexOf('@media (prefers-reduced-motion: no-preference)'), css.indexOf('@keyframes home-ember-breathe'));
  assert.match(animation, /home-ember-glow::before[^}]*animation: home-ember-breathe/);
  assert.match(animation, /home-ember-glow::after[^}]*animation: home-ember-lick/);
  assert.match(css, /\.public-tour-tabs button\[aria-selected="true"\][^}]*border-color: var\(--home-ember\)/);
});

test('homepage previews keep descriptive alt text without visible fixture captions', () => {
  const html = read(path.join(PUBLIC_DIR, 'home.html'));
  const figures = [...html.matchAll(/<figure class="(?:workbench-screen|public-tour-visual)"[^>]*>[\s\S]*?<\/figure>/g)];
  assert.equal(figures.length, 4);
  for (const [figure] of figures) {
    assert.match(figure, /<img [^>]+ alt="[^"]+"/);
    assert.doesNotMatch(figure, /<figcaption\b|with sample messages/i);
  }
  assert.match(figures[0][0], /<source [^>]+ember-mobile-preview\.webp/);
});
