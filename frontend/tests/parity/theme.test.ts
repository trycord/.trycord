import { describe, expect, it } from 'vitest';

import { applyTheme, resolveTheme, watchSystemTheme } from '../../src/platform/theme';

describe('the theme choice', () => {
  it('resolves the system choice from the system preference', () => {
    expect(resolveTheme('system', false)).toBe('dark');
    expect(resolveTheme('system', true)).toBe('light');
    expect(resolveTheme('light', false)).toBe('light');
    expect(resolveTheme('dark', true)).toBe('dark');
  });

  it('writes the resolved theme to the root element', () => {
    const root = { dataset: {} } as unknown as HTMLElement;
    expect(applyTheme('system', root, true)).toBe('light');
    expect(root.dataset.theme).toBe('light');
    expect(applyTheme('dark', root, true)).toBe('dark');
    expect(root.dataset.theme).toBe('dark');
  });
  it('follows device changes outside settings without overriding a fixed theme', () => {
    const root = { dataset: {} } as unknown as HTMLElement;
    const source = Object.assign(new EventTarget(), { matches: false });
    const dispose = watchSystemTheme(source as unknown as MediaQueryList, root);
    applyTheme('system', root, false);
    source.matches = true;
    source.dispatchEvent(new Event('change'));
    expect(root.dataset.theme).toBe('light');
    expect(root.dataset.themeChoice).toBe('system');
    applyTheme('dark', root, true);
    source.dispatchEvent(new Event('change'));
    expect(root.dataset.theme).toBe('dark');
    dispose();
  });

});
