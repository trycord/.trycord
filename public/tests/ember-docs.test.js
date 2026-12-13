'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { PUBLIC_DIR, read } = require('./helpers');
const page = (base) => read(path.join(PUBLIC_DIR, base + '.html'));

test('public landing offers distinct real, equally styled entry points', () => {
  const home = page('home');
  assert.match(home, /class="ember-door" href="\/app\/" data-app-link/);
  assert.match(home, /class="ember-door" href="\/install"/);
  assert.match(home, /<figcaption>[^<]+sample community[^<]+Trycord web app/);
});

test('docs chapter links have unique static targets without JavaScript', () => {
  for (const name of ['documentation', 'install', 'developers', 'faq']) {
    const html = page(name);
    const navigation = html.match(/<nav class="ember-doc-nav"[\s\S]*?<\/nav>/);
    assert.ok(navigation, name);
    const anchors = [...navigation[0].matchAll(/href="#([^"]+)"/g)].map((hit) => hit[1]);
    assert.ok(anchors.length >= 4, name);
    for (const anchor of anchors) assert.equal(html.split('id="' + anchor + '"').length, 2, name + '#' + anchor);
  }
});

test('install guide uses current Compose service and health path', () => {
  const install = page('install');
  assert.match(install, /cp \.env\.docker\.example \.env/);
  assert.match(install, /docker compose up -d --force-recreate trycord/);
  assert.match(install, /curl -fsS http:\/\/localhost:9971\/api\/health/);
});

test('copy buttons are progressively enhanced and announce failures', () => {
  const source = read(path.join(PUBLIC_DIR, 'js', 'ember-docs.js'));
  assert.match(source, /typeof navigator\.clipboard\.writeText !== 'function'/);
  assert.match(source, /status\.setAttribute\('role', 'status'\)/);
  assert.match(source, /catch\s*\{\s*status\.textContent = 'Copy is unavailable/);
});

test('the public theme follows the device unless explicitly selected', () => {
  const vm = require('node:vm');
  const source = read(path.join(PUBLIC_DIR, 'js', 'theme.js'));
  function theme(saved, dark) {
    let output;
    vm.runInNewContext(source, {
      localStorage: { getItem: () => saved },
      window: { matchMedia: () => ({ matches: dark }) },
      document: { documentElement: { setAttribute: (key, value) => {
        assert.equal(key, 'data-theme');
        output = value;
      } } },
    });
    return output;
  }
  assert.equal(theme(null, false), 'light');
  assert.equal(theme(null, true), 'trycord');
  assert.equal(theme('light', true), 'light');
  assert.equal(theme('trycord', false), 'trycord');
});

test('showcase labels read naturally and optional motion is gated', () => {
  const html = page('home');
  assert.doesNotMatch(html, /\d\s*\/\s*(Data ownership|Get started)|workbench-titlebar|workbench-dots/);
  const css = read(path.join(PUBLIC_DIR, 'css', 'workbench.css'));
  assert.match(css, /@media \(prefers-reduced-motion: no-preference\)[\s\S]*?animation: workbench-arrive/);
  assert.match(css, /backdrop-filter: blur\(/);
});

test('the homepage connects the moderation promise to an actual appeal flow', () => {
  const home = page('home');
  assert.match(home, /If a suspension or ban keeps you from signing in, use the action ID/);
  assert.match(home, /href="\/app\/support\/tickets" data-app-link="support\/tickets">Open moderation appeals/);
  assert.match(home, /Where it’s enabled, it protects message contents, not all account and operational data/);
});
