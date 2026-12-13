import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';

import { SettingsIndex } from '../../src/screens/SettingsIndex';

describe('the settings index', () => {
  it('links only the sections whose screens exist', () => {
    const html = renderToStaticMarkup(<SettingsIndex />);
    expect(html).toContain('href="/settings/privacy"');
    expect(html).toContain('href="/settings/notifications"');
    // An unported section is not a link, and the page does not talk about
    // itself or about a migration.
    expect(html).toContain('href="/settings/security"');
    expect(html).not.toContain('href="/settings/connections"');
    expect(html.toLowerCase()).not.toContain('rebuild');
    expect(html.toLowerCase()).not.toContain('current client');
  });
});
