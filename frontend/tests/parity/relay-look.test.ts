import { expect, it } from 'vitest';
import { relayLookDelta } from '../../src/features/activities/relayLook';

for (const sensitivity of [.006,.009]) {
  it('looks right and up in the same scene from either heading basis at sensitivity '+sensitivity,()=>{
    const practice=relayLookDelta(20,-10,sensitivity,'camera');
    const versus=relayLookDelta(20,-10,sensitivity,'server');
    // Both start looking along the world +X axis. A turn to screen right
    // faces world -Z, and looking up raises the forward ray.
    const practiceYaw=Math.PI/2+practice.yaw;
    const versusYaw=Math.PI/2-versus.yaw;
    expect(Math.cos(practiceYaw)).toBeLessThan(0);
    expect(Math.cos(versusYaw)).toBeCloseTo(Math.cos(practiceYaw));
    expect(versus.pitch).toBe(practice.pitch);
    expect(practice.pitch).toBeGreaterThan(0);
    const reverse=relayLookDelta(-20,10,sensitivity,'server');
    expect(reverse.yaw).toBe(-versus.yaw);
    expect(reverse.pitch).toBe(-versus.pitch);
  });
}
