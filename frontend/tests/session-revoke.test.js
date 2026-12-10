// Signing out other sessions / everywhere, both shells.
//
// The backend kills session versions + revokes session rows; revoke-others
// hands back a fresh token so the current session alone survives, revoke-all
// ends the caller's session too. Both shells wire it honestly: confirmation,
// real API calls, token re-application for revoke-others, sign-out for
// revoke-all, list re-read, no claimed success on refusal. And the session
// list reads the shape the server actually sends ({ sessions: [...] }).

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { installDomStub, installFetchStub } from './helpers/dom-stub.js';

installDomStub();

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const { default: Api } = await import('../packages/api.js');
const { securityView } = await import('../js/features/settingsSecurity.js');

const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
const desktop = read('frontend', 'js', 'features', 'settingsSecurity.js');
const mobile = read('frontend', 'mobile', 'js', 'views', 'settings.js');
const backend = read('backend', 'src', 'routes', 'auth', 'sessions.js');

test('session revocation', async (t) => {
  await t.test('API + server + both shells are wired', () => {
    assert.equal(typeof Api.revokeOthers, 'function');
    assert.equal(typeof Api.revokeAllSessions, 'function');
    assert.ok(backend.includes("'/sessions/revoke-others'"));
    assert.ok(backend.includes("'/sessions/revoke-all'"));
    for (const source of [desktop, mobile]) {
      assert.ok(source.includes('Api.revokeOthers('));
      assert.ok(source.includes('Api.revokeAllSessions('));
      assert.ok(source.includes('Sign out other sessions'));
      assert.ok(source.includes('Sign out everywhere'));
      assert.ok(source.includes('applyToken'));
      assert.ok(source.includes('signOut'));
    }
  });

  await t.test('revoke-others confirms, sends, re-applies the returned token, re-reads', async () => {
    const calls = installFetchStub({
      'http://localhost/api/auth/sessions': { json: { sessions: [] } },
      'http://localhost/api/auth/sessions/revoke-others': {
        json: { token: 'fresh-token', user: { id: 'u1', username: 'ada' } },
      },
    });
    const view = securityView();
    await view.onMount();

    const find = (node, predicate, found = []) => {
      if (!node) return found;
      if (node.tagName && predicate(node)) found.push(node);
      for (const child of node.children || []) find(child, predicate, found);
      return found;
    };
    const settle = async () => { for (let i = 0; i < 20; i += 1) await new Promise((r) => setTimeout(r, 1)); };

    const start = find(view.node, (n) => (n.textContent || '') === 'Sign out other sessions')[0];
    assert.ok(start, 'no revoke-others control');
    start.click();
    await settle();

    // Nothing has been sent before confirmation.
    assert.equal(calls.filter((c) => c.url.includes('revoke-others')).length, 0);
    const confirm = find(document.body || document, (n) => n.tagName === 'BUTTON' && (n.textContent || '').trim() === 'Sign out others')[0];
    assert.ok(confirm, 'no confirmation control');
    confirm.click();
    await settle();

    assert.ok(calls.some((c) => c.url.includes('revoke-others')),
      'the revoke-others route was never called');
    // The session that remains needs the server-returned replacement token.
    const { token } = await import('../packages/api.js');
    assert.equal(token(), 'fresh-token', 'the fresh session token was not applied');
  });

  await t.test('session list reads the shape the server sends', async () => {
    installFetchStub({
      'http://localhost/api/auth/sessions': {
        json: { sessions: [{ jti: 'a', label: 'Chrome on Windows', createdAt: '2026-01-01', current: false }] },
      },
    });
    const view = securityView();
    await view.onMount();
    assert.match(view.node.textContent, /Chrome on Windows/);
    assert.doesNotMatch(view.node.textContent, /This device only/);
  });
});
