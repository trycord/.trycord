// The phone's password field has the same two controls as the desk's: a way
// to read what was typed, and a reading of the phrase that is guidance rather
// than a gate. The two modules draw them separately, so both are checked.

import test from 'node:test';
import assert from 'node:assert/strict';

import { installDomStub } from './helpers/dom-stub.js';

installDomStub();

const { renderAuth } = await import('../mobile/js/views/auth.js');

// The register screen, as the reader sees it: raw, with a form in it.
function registerForm() {
  const answer = renderAuth({ screen: 'register' });
  return answer.node.querySelector('form');
}

test('the phone registration password can be revealed', () => {
  const form = registerForm();
  const password = form.querySelector('input[name="password"]');
  const toggle = [...form.querySelectorAll('button')].find((b) => /^(Show|Hide)$/.test(b.textContent));
  assert.ok(password, 'the phone registration has no password field');
  assert.ok(toggle, 'the phone password cannot be revealed');

  assert.equal(password.getAttribute('type'), 'password');
  toggle.dispatch('click');
  assert.equal(password.getAttribute('type'), 'text', 'the reveal did not change the field');
  assert.equal(toggle.textContent, 'Hide');

  toggle.dispatch('click');
  assert.equal(password.getAttribute('type'), 'password', 'the reveal did not hide it again');
});

test('the phone reads the phrase as guidance, not as a gate', () => {
  const form = registerForm();
  const password = form.querySelector('input[name="password"]');
  const reading = form.querySelector('.m-auth__strength');
  assert.ok(reading, 'the phone registration has no reading of the phrase');

  password.value = 'short';
  password.dispatch('input');
  assert.ok(/Short/.test(reading.textContent), 'a short phrase is not warned about');

  password.value = 'a long enough phrase of words';
  password.dispatch('input');
  assert.ok(!/Short/.test(reading.textContent), 'a long phrase is still warned about');
});

test('mobile verification accepts registry context and never submits a missing token', () => {
  const missing = renderAuth({ page: { id: 'verifyEmail' }, params: {}, query: new URLSearchParams() });
  assert.equal(missing.node.querySelector('h1').textContent, 'Verify email');
  assert.match(missing.node.querySelector('[role="alert"]').textContent, /link is incomplete/);
  assert.equal(missing.node.querySelector('form'), null);
  const complete = renderAuth({ page: { id: 'verifyEmail' }, params: {}, query: new URLSearchParams('token=local-fixture') });
  assert.equal(complete.node.querySelector('form button[type="submit"]').textContent, 'Verify email');
});

test('required two-step shows enrollment, not an empty sign-in challenge', async () => {
  const { State } = await import('../packages/store.js');
  const previous = State.mfaRequired;
  try {
    State.mfaRequired = true;
    const required = renderAuth({ screen: 'twoStep' });
    assert.equal(required.node.querySelector('h1').textContent, 'Set up two-step sign-in');
    assert.equal(required.node.querySelector('form button[type="submit"]').textContent, 'Get setup key');
    assert.ok(required.node.querySelector('input[name="password"]'));
  } finally { State.mfaRequired = previous; }
});
