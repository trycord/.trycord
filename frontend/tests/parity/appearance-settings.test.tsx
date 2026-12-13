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
    const row = view.getByText('Light').closest('.tb-inline') as HTMLElement;
    fireEvent.click(row.querySelector('button') as HTMLButtonElement);
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(localStorage.getItem('trycord.appearance.theme')).toBe('light');
  });

  it('applies a density to the root and remembers it', () => {
    const view = render(<AppearanceSettings />);
    const row = view.getByText('Compact').closest('.tb-inline') as HTMLElement;
    fireEvent.click(row.querySelector('button') as HTMLButtonElement);
    expect(document.documentElement.dataset.density).toBe('compact');
    expect(localStorage.getItem('trycord.density')).toBe('compact');
  });

  it('moves the old default to neutral and still remembers a new Ember choice', () => {
    localStorage.setItem('trycord.appearance.visual.v1', JSON.stringify({ accent: 'ember', text: 'large' }));
    const first = render(<AppearanceSettings />);
    expect((first.getByLabelText('Accent colour') as HTMLSelectElement).value).toBe('neutral');
    fireEvent.change(first.getByLabelText('Accent colour'), { target: { value: 'ember' } });
    first.unmount();
    const again = render(<AppearanceSettings />);
    expect((again.getByLabelText('Accent colour') as HTMLSelectElement).value).toBe('ember');
    expect(document.documentElement.dataset.visualText).toBe('large');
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
    expect(document.documentElement.dataset.visualAccent).toBe('neutral');
    expect(document.documentElement.dataset.visualMotion).toBe('system');
  });
});
