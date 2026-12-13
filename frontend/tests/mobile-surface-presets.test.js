import test from 'node:test';
import assert from 'node:assert/strict';
import { installDomStub } from './helpers/dom-stub.js';

installDomStub();
const { State } = await import('../packages/store.js');
const { readPrefs, rememberSurface, rememberGlassTransparency, resetPrefs } = await import('../mobile/js/prefs.js');
function account(id, raw) {
  State.user = { id, username: id };
  if (raw !== undefined) localStorage.setItem('trycord.mobile.' + id, JSON.stringify(raw));
}

test('fresh and unrelated-only preferences default to Frosted; legacy explicit choices survive', () => {
  account('fresh');
  assert.equal(readPrefs().surface, 'frosted');
  assert.equal(readPrefs().glassTransparency, 14);
  account('other', { density: 'compact' });
  assert.equal(readPrefs().surface, 'frosted');
  assert.equal(readPrefs().density, 'compact');
  account('legacyOff', { glass: false });
  assert.equal(readPrefs().surface, 'solid');
  account('legacyOn', { glass: true });
  assert.equal(readPrefs().surface, 'frosted');
});

test('the 0–25 slider clamps, stores independently of the preset, and does not reset other preferences', () => {
  account('custom', { density: 'comfortable' });
  rememberSurface('custom');
  assert.equal(rememberGlassTransparency(99).glassTransparency, 25);
  assert.equal(rememberGlassTransparency(-2).glassTransparency, 0);
  assert.equal(rememberGlassTransparency(18.9).glassTransparency, 19);
  rememberSurface('solid');
  assert.equal(readPrefs().glassTransparency, 19);
  assert.equal(readPrefs().density, 'comfortable');
  rememberSurface('custom');
  assert.equal(resetPrefs().surface, 'custom');
  assert.equal(readPrefs().glassTransparency, 19);
  account('different');
  assert.equal(readPrefs().glassTransparency, 14);
  account('custom');
  assert.equal(readPrefs().surface, 'custom');
  assert.equal(readPrefs().glassTransparency, 19);
});
