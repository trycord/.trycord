// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, within } from '@testing-library/react';

import { SettingsIndex } from '../../src/screens/SettingsIndex';

afterEach(() => {
  cleanup();
  history.replaceState(null, '', '/');
});

describe('the settings index', () => {
  it('links only the sections whose screens exist', () => {
    const view = render(<SettingsIndex />);
    const destinations = within(view.getByRole('list')).getAllByRole('link')
      .map(link => link.getAttribute('href'));
    expect(destinations).toHaveLength(11);
    expect(destinations).toContain('/settings/privacy');
    expect(destinations).toContain('/settings/notifications');
    expect(destinations).toContain('/settings/security');
    expect(destinations).not.toContain('/settings/connections');
    expect(view.container.textContent?.toLowerCase()).not.toContain('rebuild');
  });

  it('makes the Extensions title, description and trailing area one link', () => {
    const view = render(<SettingsIndex />);
    const description = view.getByText('Review packages, permissions and workflow runs.');
    const tile = view.getByRole('link', { name: /Extensions.*Review packages/ });
    expect(description.closest('a')).toBe(tile);
    expect(tile.parentElement?.children).toHaveLength(1);
    fireEvent.click(description);
    expect(location.pathname).toBe('/settings/extensions');
    history.replaceState(null, '', '/settings');
    fireEvent.click(tile);
    expect(location.pathname).toBe('/settings/extensions');
  });
});
