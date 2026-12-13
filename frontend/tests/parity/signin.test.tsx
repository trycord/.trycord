import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';

import { SignIn } from '../../src/screens/SignIn';

describe('the sign-in screen', () => {
  it('renders the real form with labelled fields', () => {
    const html = renderToStaticMarkup(<SignIn />);
    expect(html).toContain('Username or email');
    expect(html).toContain('Password');
    expect(html).toContain('Sign in');
    expect(html).toContain('type="password"');
    // React 19 keeps the attribute's camel casing in static markup.
    const lower = html.toLowerCase();
    expect(lower).toContain('autocomplete="username"');
    expect(lower).toContain('autocomplete="current-password"');
  });
});
