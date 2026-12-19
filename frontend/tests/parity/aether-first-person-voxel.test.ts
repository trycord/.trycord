import { describe, expect, it } from 'vitest';
import { EYE, FirstPersonVoxelPlayer } from '../../src/features/activities/aether-voxel/FirstPersonVoxelPlayer';

describe('Aether first-person voxel body', () => {
  it('uses a standing eye, bounded pitch, and yaw-aligned forward movement', () => {
    const body = new FirstPersonVoxelPlayer([.5, 0, .5], (_x, y) => y < 0);
    expect(body.eye).toEqual([.5, EYE, .5]);
    expect(body.direction[2]).toBeLessThan(-.98);
    body.look(Math.PI / 2, 20);
    expect(body.direction[1]).toBeGreaterThan(.99);
    for (let i = 0; i < 10; i++) body.step(.016, 0, 1);
    expect(body.feet[0]).toBeGreaterThan(1.2);
    expect(body.feet[2]).toBeCloseTo(.5);
  });
  it('stops at a voxel wall, jumps up a full block, and lands on it', () => {
    const body = new FirstPersonVoxelPlayer([.5, 0, .5], (x, y) => y < 0 || (x === 1 && y === 0));
    for (let i = 0; i < 24; i++) body.step(.015, 1, 0);
    expect(body.feet[0]).toBeCloseTo(.71, 3);
    expect(body.grounded).toBe(true);
    expect(body.overlaps([0, 0, 0])).toBe(true);
    expect(body.overlaps([1, 0, 0])).toBe(false);
    body.jump();
    for (let i = 0; i < 24; i++) body.step(.015, 1, 0);
    expect(body.feet[1]).toBeGreaterThan(1.15);
    expect(body.feet[0]).toBeGreaterThan(1);
    for (let i = 0; i < 20; i++) body.step(.015, 0, 0);
    expect(body.feet[1]).toBeCloseTo(1, 3);
    expect(body.grounded).toBe(true);
  });
});
