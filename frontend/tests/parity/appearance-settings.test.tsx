// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';

import { AppearanceSettings } from '../../src/screens/AppearanceSettings';

afterEach(() => {
  cleanup();
  delete document.documentElement.dataset.theme;
  delete document.documentElement.dataset.density;
  for (const name of Object.keys(document.documentElement.dataset)) {
    if (name.startsWith('visual')) delete document.documentElement.dataset[name];
  }
  localStorage.clear();
});

describe('the appearance screen', () => {
  it('applies a theme to the root and remembers it', () => {
    const view = render(<AppearanceSettings />);
    fireEvent.change(view.getByRole('combobox', { name: 'Choose colour mode' }), { target: { value: 'light' } });
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(localStorage.getItem('trycord.appearance.theme')).toBe('light');
  });

  it('applies a density to the root and remembers it', () => {
    const view = render(<AppearanceSettings />);
    fireEvent.change(view.getByRole('combobox', { name: 'Choose spacing' }), { target: { value: 'compact' } });
    expect(document.documentElement.dataset.density).toBe('compact');
    expect(localStorage.getItem('trycord.density')).toBe('compact');
  });

  it('defaults to Ember and keeps legacy Ember and readability choices', () => {
    const fresh = render(<AppearanceSettings />);
    expect((fresh.getByLabelText('Accent colour') as HTMLSelectElement).value).toBe('ember');
    fresh.unmount();
    localStorage.removeItem('trycord.appearance.visual.v2');
    localStorage.setItem('trycord.appearance.visual.v1', JSON.stringify({ accent: 'ember', text: 'large' }));
    const legacy = render(<AppearanceSettings />);
    expect((legacy.getByLabelText('Accent colour') as HTMLSelectElement).value).toBe('ember');
    expect((legacy.getByLabelText('Message text size') as HTMLSelectElement).value).toBe('large');
    fireEvent.change(legacy.getByLabelText('Accent colour'), { target: { value: 'neutral' } });
    legacy.unmount();
    const again = render(<AppearanceSettings />);
    expect((again.getByLabelText('Accent colour') as HTMLSelectElement).value).toBe('neutral');
  });

  it('defaults to frosted glass and respects a saved solid choice', () => {
    const first = render(<AppearanceSettings />);
    const panels = first.getByLabelText('Panel surfaces') as HTMLSelectElement;
    expect(panels.value).toBe('soft');
    fireEvent.change(panels, { target: { value: 'solid' } });
    expect(document.documentElement.dataset.visualPanels).toBe('solid');
    first.unmount();
    const again = render(<AppearanceSettings />);
    expect((again.getByLabelText('Panel surfaces') as HTMLSelectElement).value).toBe('solid');
  });

  it('updates, remembers and resets appearance controls without changing the theme', () => {
    const view = render(<AppearanceSettings />);
    fireEvent.change(view.getByLabelText('Accent colour'), { target: { value: 'teal' } });
    fireEvent.change(view.getByLabelText('Interface motion'), { target: { value: 'reduced' } });
    expect(document.documentElement.dataset.visualAccent).toBe('teal');
    expect(document.documentElement.dataset.visualMotion).toBe('reduced');
    expect(localStorage.getItem('trycord.appearance.visual.v2')).toContain('"accent":"teal"');
    view.unmount();
    const again = render(<AppearanceSettings />);
    expect((again.getByLabelText('Accent colour') as HTMLSelectElement).value).toBe('teal');
    fireEvent.click(again.getByRole('button', { name: 'Reset readability and style' }));
    expect(document.documentElement.dataset.visualAccent).toBe('ember');
    expect(document.documentElement.dataset.visualMotion).toBe('system');
  });
  it('uses the same saved appearance in Basic and Advanced, with one control for each setting per presentation', () => {
    const view = render(<AppearanceSettings />);
    fireEvent.change(view.getByRole('combobox', { name: 'Choose colour mode' }), { target: { value: 'light' } });
    fireEvent.click(view.getByRole('button', { name: 'Advanced' }));
    expect(view.queryByRole('combobox', { name: 'Choose colour mode' })).toBeNull();
    expect(view.getByRole('button', { name: 'Light colour mode' }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(view.getByRole('button', { name: 'Dark colour mode' }));
    fireEvent.click(view.getByRole('button', { name: 'Basic' }));
    expect((view.getByRole('combobox', { name: 'Choose colour mode' }) as HTMLSelectElement).value).toBe('dark');
  });

});
