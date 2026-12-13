// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, within } from '@testing-library/react';

import { setSettingsPresentation, SETTINGS_PRESENTATION_KEY } from '../../src/features/settings/presentation';
import { SettingsIndex } from '../../src/screens/SettingsIndex';
import { session } from '../../src/platform/session';

afterEach(() => {
  cleanup();
  session.set({ status: 'signed-out', user: null, error: null });
  localStorage.clear();
  history.replaceState(null, '', '/');
});

describe('the settings index', () => {
  it('keeps Administration discoverable only with a server-confirmed platform role', () => {
    for (const isAdmin of [false, true]) {
      session.set({ status: 'signed-in', error: null, user: { id: 'alice', username: 'alice', displayName: 'Alice', isAdmin } });
      const view = render(<SettingsIndex />);
      const shortcut = view.queryByRole('link', { name: /Administration/ });
      expect(shortcut?.getAttribute('href') ?? null).toBe(isAdmin ? '/admin' : null);
      view.unmount();
    }
  });
  it('links only the sections whose screens exist', () => {
    setSettingsPresentation('advanced');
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
    setSettingsPresentation('advanced');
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
  it('defaults to six everyday sections but searches across Advanced without switching mode', () => {
    const view = render(<SettingsIndex />);
    expect(within(view.getByRole('list')).getAllByRole('link')).toHaveLength(6);
    expect(view.queryByRole('group', { name: 'Settings view' })).toBeNull();
    fireEvent.change(view.getByRole('searchbox'), { target: { value: 'encrypted key recovery' } });
    expect(view.getByRole('link', { name: /Encryption/ }).getAttribute('href')).toBe('/settings/encryption');
    expect(localStorage.getItem(SETTINGS_PRESENTATION_KEY)).toBeNull();
  });

});
