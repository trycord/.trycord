import { describe, expect, it } from 'vitest';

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
