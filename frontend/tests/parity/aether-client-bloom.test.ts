import { describe, expect, it } from 'vitest';
import { aetherBloomDimensions } from '../../src/features/activities/clientThreeBloom';

describe('Aether HDR target sizing', () => {
  it('scales the same scene target with different blur quality budgets', () => {
    expect(aetherBloomDimensions(320, 240, 'medium')).toEqual({scene:[320,240],blur:[80,60]});
    expect(aetherBloomDimensions(320, 240, 'high')).toEqual({scene:[320,240],blur:[112,84]});
    expect(aetherBloomDimensions(320, 240, 'ultra')).toEqual({scene:[320,240],blur:[160,120]});
  });
  it('fits both dimension and pixel budgets without distorting aspect ratio', () => {
    const {scene:[w,h],blur:[bw,bh]}=aetherBloomDimensions(5120, 1440, 'ultra');
    expect(w).toBeLessThanOrEqual(2048);
    expect(w*h).toBeLessThanOrEqual(2_097_152);
    expect(Math.abs(w/h-5120/1440)).toBeLessThan(.02);
    expect(bw).toBe(w/2);
    expect(bh).toBe(h/2);
    const square=aetherBloomDimensions(4096,4096,'ultra');
    expect(square.scene[0]*square.scene[1]).toBeLessThanOrEqual(2_097_152);
  });
  it('never allocates an empty target, even on invalid dimensions', () => {
    expect(aetherBloomDimensions(NaN, -2, 'high')).toEqual({scene:[1,1],blur:[1,1]});
  });
});
