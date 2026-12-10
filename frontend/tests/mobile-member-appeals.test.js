import test from 'node:test';
import assert from 'node:assert/strict';

import { installDomStub, waitFor } from './helpers/dom-stub.js';

installDomStub();
globalThis.requestAnimationFrame = (callback) => { callback(); return 1; };

const Api = (await import('../packages/api.js')).default;
const { renderSettings } = await import('../mobile/js/views/settings.js');
const { closeSheet } = await import('../mobile/js/ui.js');

function find(node, predicate, found = []) {
  if (!node) return found;
  if (node.tagName && predicate(node)) found.push(node);
  for (const child of node.children || []) find(child, predicate, found);
  return found;
}

test('phone member appeals use real eligible + own appeal contracts and optional reason + evidence', async () => {
  const originals = {
    privacy: Api.privacy,
    blocks: Api.blocks,
    myReports: Api.myReports,
    eligibleAppeals: Api.eligibleAppeals,
    myAppeals: Api.myAppeals,
    appeals: Api.appeals,
  };
  const calls = [];
  try {
    Api.privacy = async () => ({ friendRequests: 'everyone', dms: 'everyone', presence: 'everyone' });
    Api.blocks = async () => [];
    Api.myReports = async () => [];
    Api.eligibleAppeals = async () => [{
      actionId: 'action-1',
      actionType: 'COMMUNITY_TIMEOUT',
      reason: 'A restriction',
      serverName: 'A community',
      createdAt: new Date().toISOString(),
      appeal: null,
    }];
    Api.myAppeals = async () => [];
    Api.appeals = async (body) => { calls.push(body); return { id: 'appeal-1' }; };

    const view = renderSettings({ page: { id: 'settings.privacy' }, params: {}, rest: [] });
    await view.onMount();
    const appeal = find(view.node, (node) => node.tagName === 'BUTTON'
      && node.getAttribute?.('aria-label') === 'Appeal community timeout')[0];
    assert.ok(appeal, 'eligible member action has an Appeal action');
    appeal.click();

    const sheet = await waitFor(() => document.body.querySelector('.m-sheet'));
    assert.ok(sheet, 'appeal form opens');
    const words = sheet.querySelector('.m-area');
    const evidence = sheet.querySelector('.m-input');
    assert.ok(words && evidence);
    // Both fields are optional; blank reason + no evidence must still work.
    const go = sheet.querySelector('.m-go');
    assert.ok(go);
    go.click();
    assert.ok(await waitFor(() => calls.length === 1));
    assert.deepEqual(calls[0], { actionId: 'action-1', reason: '' });
  } finally {
    closeSheet();
    Object.assign(Api, originals);
  }
});

test('phone appeal sheet sends optional evidence when supplied', async () => {
  const originals = {
    privacy: Api.privacy,
    blocks: Api.blocks,
    myReports: Api.myReports,
    eligibleAppeals: Api.eligibleAppeals,
    myAppeals: Api.myAppeals,
    appeals: Api.appeals,
  };
  const calls = [];
  try {
    Api.privacy = async () => ({});
    Api.blocks = async () => [];
    Api.myReports = async () => [];
    Api.eligibleAppeals = async () => [{ actionId: 'a2', actionType: 'WARN', appeal: null }];
    Api.myAppeals = async () => [];
    Api.appeals = async (body) => { calls.push(body); return {}; };

    const view = renderSettings({ page: { id: 'settings.privacy' } });
    await view.onMount();
    const appeal = find(view.node, (node) => node.tagName === 'BUTTON'
      && node.getAttribute?.('aria-label') === 'Appeal warn')[0];
    assert.ok(appeal);
    appeal.click();
    const sheet = await waitFor(() => [...document.querySelectorAll('.m-sheet')]
      .find((candidate) => candidate.classList.contains('is-open')) || null);
    sheet.querySelector('.m-area').value = 'This was a misunderstanding';
    // The only other input in this newly opened sheet is optional evidence.
    sheet.querySelector('.m-input').value = 'attachment-1';
    sheet.querySelector('.m-go').click();
    assert.ok(await waitFor(() => calls.length === 1));
    assert.deepEqual(calls[0], {
      actionId: 'a2',
      reason: 'This was a misunderstanding',
      kind: 'ATTACHMENT',
      referenceId: 'attachment-1',
    });
  } finally {
    closeSheet();
    Object.assign(Api, originals);
  }
});
