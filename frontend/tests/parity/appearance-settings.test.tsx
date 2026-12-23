// @vitest-environment jsdom
import { beforeEach, afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';

import { AppearanceSettings } from '../../src/screens/AppearanceSettings';

beforeEach(() => { localStorage.setItem('trycord.appearance.preset', 'ember'); });

afterEach(() => {
  cleanup();
  delete document.documentElement.dataset.theme;
  delete document.documentElement.dataset.density;
  for (const name of Object.keys(document.documentElement.dataset)) {
    if (name.startsWith('visual')) delete document.documentElement.dataset[name];
  }
  document.documentElement.style.removeProperty('--glass-custom-coverage');
  document.documentElement.style.removeProperty('--eg-custom-blur');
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

  it('stores the custom slider separately, applies the real coverage token and restores it after another preset', () => {
    const view = render(<AppearanceSettings />);
    fireEvent.change(view.getByLabelText('Panel surfaces'), { target: { value: 'custom' } });
    const slider = view.getByRole('slider', { name: 'Glass transparency' });
    fireEvent.change(slider, { target: { value: '22' } });
    expect(document.documentElement.dataset.visualPanels).toBe('custom');
    expect(document.documentElement.style.getPropertyValue('--glass-custom-coverage')).toBe('78%');
    expect(slider.getAttribute('aria-valuetext')).toBe('22% transparent');
    expect(view.container.querySelector('.tc-glass-swatch')?.getAttribute('aria-hidden')).toBe('true');
    expect(localStorage.getItem('trycord.appearance.visual.v2')).toContain('"glassTransparency":22');
    fireEvent.change(view.getByLabelText('Panel surfaces'), { target: { value: 'solid' } });
    expect(view.queryByRole('slider')).toBeNull();
    view.unmount();
    const again = render(<AppearanceSettings />);
    expect((again.getByLabelText('Panel surfaces') as HTMLSelectElement).value).toBe('solid');
    fireEvent.change(again.getByLabelText('Panel surfaces'), { target: { value: 'custom' } });
    expect((again.getByRole('slider') as HTMLInputElement).value).toBe('22');
  });

  it('retains the saved custom choice and high contrast without importing invalid percentages', () => {
    localStorage.setItem('trycord.appearance.visual.v2', JSON.stringify({
      panels: 'custom', contrast: 'high', glassTransparency: 700,
    }));
    localStorage.setItem('trycord.appearance.theme', 'light');
    const view = render(<AppearanceSettings />);
    expect((view.getByRole('slider') as HTMLInputElement).value).toBe('80');
    expect((view.getByLabelText('Interface contrast') as HTMLSelectElement).value).toBe('high');
    expect((view.getByLabelText('Choose colour mode') as HTMLSelectElement).value).toBe('light');
    expect((view.getByLabelText('Panel surfaces') as HTMLSelectElement).value).toBe('custom');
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

it('applies quality immediately, clamps custom blur, and remembers independent choices', () => {
  localStorage.setItem('trycord.appearance.visual.v2', JSON.stringify({panels:'custom',glassTransparency:19,effectsBlur:999}));
  const view=render(<AppearanceSettings/>);
  const quality=view.getByLabelText('Visual effects quality');
  expect((quality as HTMLSelectElement).value).toBe('balanced');
  fireEvent.change(quality,{target:{value:'minimal'}});
  expect(document.documentElement.dataset.visualEffects).toBe('minimal');
  fireEvent.change(quality,{target:{value:'custom'}});
  const blur=view.getByRole('slider',{name:'Floating panel blur'});
  expect((blur as HTMLInputElement).value).toBe('16');
  fireEvent.change(blur,{target:{value:'8'}});
  expect(document.documentElement.style.getPropertyValue('--eg-custom-blur')).toBe('8px');
  expect(document.documentElement.style.getPropertyValue('--glass-custom-coverage')).toBe('81%');
  view.unmount();
  const next=render(<AppearanceSettings/>);
  expect((next.getByLabelText('Visual effects quality') as HTMLSelectElement).value).toBe('custom');
  expect((next.getByRole('slider',{name:'Floating panel blur'}) as HTMLInputElement).value).toBe('8');
});

it('renders dashboard appearance without modifying saved preferences', async () => {
  const { applyTheme } = await import('../../src/platform/theme');
  const { applyVisualPreferences, storedVisualPreferences } = await import('../../src/platform/visualPreferences');
  localStorage.setItem('trycord.appearance.theme','system');
  const original = JSON.stringify({panels:'solid',motion:'reduced'});
  localStorage.setItem('trycord.appearance.visual.v2',original);
  const root = document.createElement('div');
  applyTheme('light',root,false,false);
  applyVisualPreferences(storedVisualPreferences(),root,false);
  expect(root.dataset.theme).toBe('light');
  expect(root.dataset.visualPanels).toBe('solid');
  expect(localStorage.getItem('trycord.appearance.theme')).toBe('system');
  expect(localStorage.getItem('trycord.appearance.visual.v2')).toBe(original);
});
