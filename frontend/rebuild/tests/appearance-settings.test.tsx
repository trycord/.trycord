// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';

import { AppearanceSettings } from '../src/screens/AppearanceSettings';

afterEach(() => {
  cleanup();
  delete document.documentElement.dataset.theme;
  delete document.documentElement.dataset.density;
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
});
