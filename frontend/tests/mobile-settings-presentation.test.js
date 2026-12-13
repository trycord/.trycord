import test from 'node:test';
import assert from 'node:assert/strict';
import { installDomStub } from './helpers/dom-stub.js';

installDomStub();
const { renderSettings } = await import('../mobile/js/views/settings.js');
const { changeSettingsPresentation, readSettingsPresentation, SETTINGS_PRESENTATION_KEY } =
  await import('../mobile/js/views/settings-presentation.js');

function descendants(node, match) {
  return [node, ...(node.children || []).flatMap(child => descendants(child, () => true))].filter(match);
}
function button(view, title) {
  return descendants(view.node, node => node.tagName === 'BUTTON' && node.textContent === title)[0];
}
function hasText(view, title) {
  return descendants(view.node, node => node.tagName && node.textContent === title).length > 0;
}
const home = () => renderSettings({ page: { id: 'settings' } });

test('standalone settings defaults to Basic and Advanced retains each original route', () => {
  localStorage.clear();
  localStorage.setItem('trycord.motion', 'reduced');
  const view = home();
  view.onMount();
  try {
    assert.equal(button(view, 'Basic').getAttribute('aria-pressed'), 'true');
    for (const title of ['Your profile', 'Security', 'Privacy', 'Notifications', 'Appearance', 'Connection']) assert.ok(hasText(view, title));
    for (const title of ['Language', 'Encryption', 'Updates']) assert.equal(hasText(view, title), false);
    button(view, 'Advanced').click();
    assert.equal(button(view, 'Advanced').getAttribute('aria-pressed'), 'true');
    assert.equal(localStorage.getItem(SETTINGS_PRESENTATION_KEY), 'advanced');
    assert.equal(localStorage.getItem('trycord.motion'), 'reduced');
    for (const title of ['Language', 'Encryption', 'Updates']) assert.ok(hasText(view, title));
    assert.equal(button(home(), 'Advanced').getAttribute('aria-pressed'), 'true');
    button(view, 'Basic').click();
    assert.equal(localStorage.getItem(SETTINGS_PRESENTATION_KEY), 'basic');
    assert.equal(localStorage.getItem('trycord.motion'), 'reduced');
  } finally { view.cleanup(); }
});

test('search finds advanced sections in Basic and clears without changing the saved mode', () => {
  changeSettingsPresentation('basic');
  const view = home();
  view.onMount();
  try {
    const input = view.node.querySelector('#m-settings-filter');
    input.value = 'encryption recovery';
    input.dispatch('input');
    assert.ok(hasText(view, 'Encryption'));
    assert.ok(hasText(view, '1 matching section.'));
    input.value = 'not present';
    input.dispatch('input');
    assert.ok(hasText(view, 'No matching settings.'));
    button(view, 'Clear search').click();
    assert.ok(hasText(view, 'Appearance'));
    assert.equal(button(view, 'Basic').getAttribute('aria-pressed'), 'true');
    assert.equal(readSettingsPresentation(), 'basic');
  } finally { view.cleanup(); }
});

test('storage-denied browsers retain the selected view for the tab without crashing', () => {
  const write = localStorage.setItem;
  try {
    localStorage.setItem = () => { throw new Error('Storage disabled'); };
    changeSettingsPresentation('advanced');
    assert.equal(readSettingsPresentation(), 'advanced');
    assert.equal(button(home(), 'Advanced').getAttribute('aria-pressed'), 'true');
  } finally {
    localStorage.setItem = write;
    changeSettingsPresentation('basic');
  }
});
