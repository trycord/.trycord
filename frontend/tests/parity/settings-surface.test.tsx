// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, within } from '@testing-library/react';
import { SettingsNavigation, SettingsPage, SettingsPanel, SettingsSurface } from '../../src/features/settings/SettingsSurface';
import { SettingsIndex } from '../../src/screens/SettingsIndex';

afterEach(() => {
  cleanup();
  history.replaceState(null, '', '/');
});

describe('personal settings navigation', () => {
  it('marks the active desktop section and exposes all real destinations', () => {
    const { getByRole } = render(<SettingsNavigation pathname="/settings/privacy" />);
    const navigation = within(getByRole('navigation', { name: 'Settings sections' }));
    expect(navigation.getAllByRole('link')).toHaveLength(12);
    expect(navigation.getByRole('link', { name: 'Privacy' }).getAttribute('aria-current')).toBe('page');
  });

  it('offers the same links in the mobile picker and moves focus after navigation', () => {
    const view = render(<SettingsSurface path="/settings/security"><div>Screen</div></SettingsSurface>);
    const details = view.container.querySelector('details')!;
    details.open = true;
    const nav = within(view.getByRole('navigation', { name: 'Settings sections' }));
    expect(nav.getByRole('link', { name: 'Appearance' }).getAttribute('href')).toBe('/settings/appearance');
    view.rerender(<SettingsSurface path="/settings/appearance"><div>Screen</div></SettingsSurface>);
    expect(details.open).toBe(false);
    expect(document.activeElement).toBe(view.container.firstElementChild);
    expect(view.getByRole('navigation', { name: 'Settings breadcrumb' }).textContent).toBe('SettingsAppearance');
  });

  it('focuses the named section without leaving the settings route', () => {
    history.replaceState(null, '', '/settings/privacy');
    const view = render(<SettingsPage title="Privacy" summary="Settings" links={[{ id: 'data', name: 'Account data' }]}>
      <SettingsPanel id="data" title="Your data">Export options</SettingsPanel>
    </SettingsPage>);
    fireEvent.click(view.getByRole('button', { name: 'Account data' }));
    expect(document.activeElement).toBe(view.getByRole('heading', { name: 'Your data' }));
    expect(location.pathname).toBe('/settings/privacy');
  });

  it('searches settings by feature rather than title only', () => {
    const view = render(<SettingsIndex />);
    fireEvent.change(view.getByRole('searchbox', { name: 'Find a setting' }), { target: { value: 'authenticator' } });
    expect(view.getByRole('status').textContent).toBe('1 matching section.');
    expect(view.getAllByRole('link')).toHaveLength(1);
    expect(view.getByRole('link').getAttribute('href')).toBe('/settings/security');
  });
});
