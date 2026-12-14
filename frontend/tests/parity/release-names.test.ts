import { expect, it } from 'vitest';
import { releaseNameFor } from '../../build-version';
import entries from '../../release-names.json';

it('selects by exact package version, without leaking a future name', () => {
  expect(releaseNameFor('1.0.0-rc8', entries)).toBe('Ember Relay');
  expect(releaseNameFor('1.0.0-rc9', entries)).toBe('Unending Ember');
  expect(releaseNameFor('1.0.0-rc12', entries)).toBe('Signal Bloom');
  expect(() => releaseNameFor('9000.0.0-rc1', entries)).toThrow('Assign a unique name');
});

it('rejects duplicate versions and case, spacing or Unicode variants of names', () => {
  expect(() => releaseNameFor('1.0.0-rc8', [...entries, { version: '1.0.0-rc8', name: 'New name' }])).toThrow('Duplicate Trycord release version');
  expect(() => releaseNameFor('1.0.0-rc8', [...entries, { version: '9000.0.0-rc1', name: 'ＥＭＢＥＲ  relay' }])).toThrow('Duplicate Trycord release name');
});
