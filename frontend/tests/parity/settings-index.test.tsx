// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, within } from '@testing-library/react';

import { SettingsIndex } from '../../src/screens/SettingsIndex';

afterEach(() => {
  cleanup();
  localStorage.clear();
  history.replaceState(null, '', '/');
});

describe('the settings index', () => {
  it('links only the sections whose screens exist', () => {
    const view = render(<SettingsIndex />);
    fireEvent.click(view.getByRole('button', { name: 'Advanced' }));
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
    fireEvent.click(view.getByRole('button', { name: 'Advanced' }));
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
  it('defaults to six everyday sections but searches across Advanced without switching mode', () => {
    const view = render(<SettingsIndex />);
    expect(within(view.getByRole('list')).getAllByRole('link')).toHaveLength(6);
    expect(view.getByRole('button', { name: 'Basic' }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.change(view.getByRole('searchbox'), { target: { value: 'encrypted key recovery' } });
    expect(view.getByRole('link', { name: /Encryption/ }).getAttribute('href')).toBe('/settings/encryption');
    expect(view.getByRole('button', { name: 'Basic' }).getAttribute('aria-pressed')).toBe('true');
  });

});
