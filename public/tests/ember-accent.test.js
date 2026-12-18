const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const fromRoot = (name) => fs.readFileSync(path.join(__dirname, '../..', name), 'utf8');
test('secondary site pages and the legacy Ember palette inherit the brand accent', () => {
  const publicGround = fromRoot('public/css/public-ground.css');
  assert.match(publicGround, /--public-ember:\s*var\(--tc-brand\)/);
  assert.match(publicGround, /--public-fill:\s*var\(--tc-brand\)/);
  for (const name of ['tokens.css', 'design-tokens.css']) {
    const css = fromRoot('public/css/' + name);
    const ember = css.match(/:root\[data-theme='ember'\]\s*\{([^}]+)\}/)[1];
    assert.match(ember, /--color-accent:\s*var\(--tc-brand\)/);
    assert.match(ember, /--color-background:\s*#101114/);
    assert.doesNotMatch(ember, /#ff8c1a/i);
    assert.match(css, /:root\[data-theme='high-contrast'\][^}]+--color-accent:\s*#ffb020/i);
  }
});
test('auth and profile surfaces do not reuse decorative gold as an interaction colour', () => {
  assert.match(fromRoot('frontend/src/screens/auth-frame.css'), /--auth-accent-text:\s*var\(--tc-brand-hover\)/);
  for (const name of ['mobile.css', 'app.css']) {
    assert.match(fromRoot('frontend/mobile/css/' + name), /--gate-accent:\s*var\(--brand-hover\)/);
  }
  assert.match(fromRoot('frontend/src/features/profiles/personal-space.css'), /--space-accent:\s*var\(--eg-interactive-hover\)/);
});
