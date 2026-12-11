import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';

import { SettingsIndex } from '../src/screens/SettingsIndex';

describe('the settings index', () => {
  it('links only the ported sections and names the rest honestly', () => {
    const html = renderToStaticMarkup(<SettingsIndex />);
    expect(html).toContain('href="/settings/privacy"');
    expect(html).toContain('href="/settings/notifications"');
    expect(html).toContain('Still in the current client');
    expect(html).toContain('Security');
    // An unported section is named, never a link.
    expect(html).not.toContain('href="/settings/security"');
  });
});
