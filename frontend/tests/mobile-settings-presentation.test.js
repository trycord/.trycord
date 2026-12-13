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
const appearance = () => renderSettings({ page: { id: 'settings.appearance' } });
const switches = view => descendants(view.node, node => node.getAttribute?.('role') === 'switch');
function toggle(view, value) {
  const [control] = switches(view);
  control.checked = value;
  control.dispatch('change');
}


test('standalone settings defaults to Basic and Advanced retains each original route', () => {
  localStorage.clear();
  localStorage.setItem('trycord.motion', 'reduced');
  const view = home();
  view.onMount();
  try {
    assert.equal(switches(view).length, 0);
    assert.ok(hasText(view, 'Basic view · Everyday settings.'));
    const editor = appearance();
    assert.equal(switches(editor).length, 1);
    assert.equal(switches(editor)[0].checked, false);
    for (const title of ['Your profile', 'Security', 'Privacy', 'Notifications', 'Appearance', 'Connection']) assert.ok(hasText(view, title));
    for (const title of ['Language', 'Encryption', 'Updates']) assert.equal(hasText(view, title), false);
    toggle(editor, true);
    assert.ok(hasText(view, 'Advanced view · All settings.'));
    assert.equal(localStorage.getItem(SETTINGS_PRESENTATION_KEY), 'advanced');
    assert.equal(localStorage.getItem('trycord.motion'), 'reduced');
    for (const title of ['Language', 'Encryption', 'Updates']) assert.ok(hasText(view, title));
    assert.equal(switches(appearance())[0].checked, true);
    assert.equal(switches(home()).length, 0);
    toggle(editor, false);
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
    assert.ok(hasText(view, 'Basic view · Everyday settings.'));
    assert.equal(readSettingsPresentation(), 'basic');
  } finally { view.cleanup(); }
});

test('storage-denied browsers retain the selected view for the tab without crashing', () => {
  const write = localStorage.setItem;
  try {
    localStorage.setItem = () => { throw new Error('Storage disabled'); };
    changeSettingsPresentation('advanced');
    assert.equal(readSettingsPresentation(), 'advanced');
    assert.equal(switches(appearance())[0].checked, true);
    assert.equal(switches(home()).length, 0);
  } finally {
    localStorage.setItem = write;
    changeSettingsPresentation('basic');
  }
});
