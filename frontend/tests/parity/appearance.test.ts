import { describe, expect, it } from 'vitest';

import { applyAppearancePreset, storedAppearancePreset } from '../../src/platform/appearancePreset';
import { applyTheme } from '../../src/platform/theme';
import { applyDensity, isDensity, storedDensity } from '../../src/platform/appearance';
import type { KeyValueStorage } from '../../src/platform/storage';

function memoryStorage(): KeyValueStorage {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => { map.set(key, value); },
    removeItem: (key) => { map.delete(key); },
  };
}

describe('interface density', () => {
  it('knows exactly the three profiles', () => {
    expect(isDensity('compact')).toBe(true);
    expect(isDensity('spacious')).toBe(true);
    expect(isDensity('roomy')).toBe(false);
    expect(isDensity(null)).toBe(false);
  });

  it('defaults to comfortable and remembers a real choice', () => {
    const storage = memoryStorage();
    expect(storedDensity(storage)).toBe('comfortable');
    const root = { dataset: {} } as unknown as HTMLElement;
    expect(applyDensity('compact', root, storage)).toBe('compact');
    expect(root.dataset.density).toBe('compact');
    expect(storedDensity(storage)).toBe('compact');
  });

  it('ignores a stored value that is not a profile', () => {
    const storage = memoryStorage();
    storage.setItem('trycord.density', 'enormous');
    expect(storedDensity(storage)).toBe('comfortable');
  });
});

describe('appearance presets', () => {
  it('defaults to Ember, has independent spacing, and does not erase the existing Ember choice', () => {
    const storage = memoryStorage();
    const root = { dataset: {} } as unknown as HTMLElement;
    expect(storedAppearancePreset(storage, Date.parse('2026-11-30T12:00:00Z'))).toBe('ember');
    expect(storedDensity(storage, 'slate')).toBe('compact');
    expect(storedDensity(storage, 'paper')).toBe('spacious');
    applyDensity('compact', root, storage);
    applyAppearancePreset('paper', root, storage);
    applyDensity('comfortable', root, storage, 'paper');
    expect(storedAppearancePreset(storage)).toBe('paper');
    expect(root.dataset.appearancePreset).toBe('paper');
    expect(storedDensity(storage, 'paper')).toBe('comfortable');
    expect(storedDensity(storage)).toBe('compact');
  });

  it('persists Frost as a separate dark preset with independent density', () => {
    const storage = memoryStorage();
    const root = { dataset: {} } as unknown as HTMLElement;
    applyAppearancePreset('frost', root, storage);
    applyDensity('spacious', root, storage, 'frost');
    expect(storedAppearancePreset(storage)).toBe('frost');
    expect(storedDensity(storage, 'frost')).toBe('spacious');
    expect(storedDensity(storage)).toBe('comfortable');
    expect(applyTheme('system', root, true)).toBe('dark');
    expect(root.dataset.themeChoice).toBe('system');
  });

  it('keeps Paper light and Slate dark without losing Ember system choice', () => {
    const storage = memoryStorage();
    const root = { dataset: {} } as unknown as HTMLElement;
    applyAppearancePreset('paper', root, storage);
    expect(applyTheme('system', root, false)).toBe('light');
    expect(root.dataset.themeChoice).toBe('system');
    applyAppearancePreset('slate', root, storage);
    expect(applyTheme('system', root, true)).toBe('dark');
    applyAppearancePreset('ember', root, storage);
    expect(applyTheme('system', root, true)).toBe('light');
  });
});

describe('the one-time Christmas Frost default', () => {
  it('uses the exact Bucharest calendar window without persisting the temporary preset', () => {
    const values = new Map<string, string>();
    const storage = {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => { values.set(key, value); },
      removeItem: (key: string) => { values.delete(key); },
    };
    expect(storedAppearancePreset(storage, Date.parse('2026-12-19T21:59:59.999Z'))).toBe('ember');
    expect(storedAppearancePreset(storage, Date.parse('2026-12-19T22:00:00Z'))).toBe('frost');
    expect(storedAppearancePreset(storage, Date.parse('2027-01-09T21:59:59.999Z'))).toBe('frost');
    expect(storedAppearancePreset(storage, Date.parse('2027-01-09T22:00:00Z'))).toBe('ember');
    expect(storedAppearancePreset(storage, Date.parse('2027-12-25T00:00:00Z'))).toBe('ember');
    expect(values.size).toBe(0);
  });

  it('preserves every existing valid choice, including Ember and explicit Frost after expiry', () => {
    const root = { dataset: {} } as unknown as HTMLElement;
    const values = new Map<string, string>();
    const storage = {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => { values.set(key, value); },
      removeItem: (key: string) => { values.delete(key); },
    };
    for (const preset of ['ember', 'slate', 'paper', 'frost'] as const) {
      applyAppearancePreset(preset, root, storage);
      expect(storedAppearancePreset(storage, Date.parse('2026-12-25T00:00:00Z'))).toBe(preset);
      expect(storedAppearancePreset(storage, Date.parse('2027-01-10T00:00:00Z'))).toBe(preset);
    }
  });
});
