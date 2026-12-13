import { describe, expect, it } from 'vitest';
import { accentInk, checkPersonalPackage, contrast, opaqueColor } from '../../src/platform/personalPalette';

function packageWith(tokens: Record<string, string>) {
  return { schemaVersion: 1, name: 'Preview', version: '1.0', tokens };
}

describe('personal theme packages', () => {
  it('accepts known colours and refuses injected CSS and translucent surfaces', () => {
    expect(opaqueColor('#abc')).toBe('#aabbcc');
    expect(opaqueColor('#123456ff')).toBe('#123456');
    expect(checkPersonalPackage(packageWith({ pg: '#12345610' })).palette).toBeUndefined();
    expect(checkPersonalPackage(packageWith({ accent: 'url(https://example.invalid/a)' })).palette).toBeUndefined();
    expect(checkPersonalPackage(packageWith({ extra: '#000' })).palette).toBeUndefined();
  });

  it('requires both legible text and visible accents and produces legible accent ink', () => {
    expect(checkPersonalPackage(packageWith({ txt: '#212121' })).palette).toBeUndefined();
    expect(checkPersonalPackage(packageWith({ accent: '#22242b' })).palette).toBeUndefined();
    const valid = checkPersonalPackage(packageWith({ accent: '#ffa074' }));
    expect(valid.palette?.tokens.accent).toBe('#ffa074');
    expect(contrast('#ffa074', accentInk('#ffa074'))).toBeGreaterThan(4.5);
  });
});
