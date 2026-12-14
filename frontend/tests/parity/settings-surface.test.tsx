// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, render, within } from '@testing-library/react';
import { AdvancedSettings, SettingsNavigation, SettingsPage, SettingsPanel, SettingsSurface } from '../../src/features/settings/SettingsSurface';
import { SettingsIndex } from '../../src/screens/SettingsIndex';
import { setSettingsPresentation } from '../../src/features/settings/presentation';

afterEach(() => {
  cleanup();
  localStorage.clear();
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
    act(() => setSettingsPresentation('advanced'));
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
  it('records the directory query with navigation so returning restores it', () => {
    history.replaceState(null, '', '/settings');
    const view = render(<SettingsIndex />);
    fireEvent.change(view.getByRole('searchbox'), { target: { value: 'key backup' } });
    fireEvent.click(view.getByRole('link', { name: 'Encryption' }));
    expect(location.pathname).toBe('/settings/encryption');
    expect(history.state.settingsFromDirectory).toBe(true);
    view.unmount();
    history.replaceState({ settingsDirectory: { owner: null, query: 'key backup', top: 0, selected: '/settings/encryption' } }, '', '/settings');
    const returned = render(<SettingsIndex />);
    expect((returned.getByRole('searchbox') as HTMLInputElement).value).toBe('key backup');
    expect(returned.queryByText('Registered devices, safety numbers and encrypted key recovery.')).toBeNull();
  });

  it('opens a direct section fragment in Basic and retains the same editor between modes', () => {
    history.replaceState(null, '', '/settings/privacy#setting-data');
    const page = <SettingsPage title="Privacy" summary="Settings"><AdvancedSettings title="Account data">
      <SettingsPanel id="data" title="Your data"><input aria-label="Draft reason" /></SettingsPanel>
    </AdvancedSettings></SettingsPage>;
    const view = render(page);
    const field = view.getByLabelText('Draft reason');
    expect(field.closest('details')?.open).toBe(true);
    fireEvent.change(field, { target: { value: 'Keep my draft' } });
    act(() => setSettingsPresentation('advanced'));
    expect(view.getByLabelText('Draft reason')).toBe(field);
    expect((field as HTMLInputElement).value).toBe('Keep my draft');
    view.unmount();
    const next = render(page);
    expect(next.queryByRole('group', { name: 'Settings view' })).toBeNull();
    expect(next.getByLabelText('Draft reason').closest('details')?.open).toBe(true);
  });

});
