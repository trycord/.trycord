import { describe, expect, it } from 'vitest';
import { BLOCK } from '../../../backend/src/services/activities/voxels/chunks.mjs';
import { BRICK, TerraforgeWorld, WORLD_MAX_XZ, parseSave } from '../../src/features/activities/terraforge/world';
import type { VoxelPoint } from '../../../backend/src/services/activities/voxels/query.mjs';

describe('Terraforge local world', () => {
  it('mines two stone, crafts and places forge brick, reloads both state and inventory', () => {
    const world = new TerraforgeWorld();
    const stone: VoxelPoint[] = [];
    for (let x = 0; x < 12 && stone.length < 2; x++) if (world.block(x, -8, 0) === BLOCK.STONE) stone.push([x, -8, 0]);
    expect(stone).toHaveLength(2);
    expect(world.craft()).toBe(false);
    for (const point of stone) expect(world.mine(point).remesh?.length).toBeGreaterThan(0);
    expect(world.count(BLOCK.STONE)).toBe(2);
    expect(world.craft()).toBe(true);
    expect(world.count(BLOCK.STONE)).toBe(0);
    expect(world.count(BRICK)).toBe(1);
    expect(world.place(stone[0]!, BRICK).remesh?.length).toBeGreaterThan(0);
    const reloaded = new TerraforgeWorld(parseSave(world.serialize()));
    expect(reloaded.block(...stone[0]!)).toBe(BRICK);
    expect(reloaded.block(...stone[1]!)).toBe(BLOCK.AIR);
    expect(reloaded.count(BLOCK.STONE)).toBe(0);
    expect(reloaded.count(BRICK)).toBe(0);
    expect(reloaded.mine(stone[0]!).message).toContain('forge brick');
    expect(reloaded.count(BRICK)).toBe(1);
  });

  it('bounds play and validates saves, and culls against edited touching neighbors', () => {
    const world = new TerraforgeWorld();
    expect(world.mine([1, -16, 1]).remesh).toBeUndefined();
    expect(world.place([WORLD_MAX_XZ, 0, 0], BLOCK.STONE).remesh).toBeUndefined();
    expect(world.borders([0, -1, 0])['x+']?.[8]).toBe(1);
    expect(world.mine([16, -8, 0]).remesh).toContainEqual([0, -1, 0]);
    expect(world.borders([0, -1, 0])['x+']?.[8]).toBe(0);
    const raw = JSON.parse(world.serialize());
    expect(() => parseSave(JSON.stringify({ ...raw, terrain: -1 }))).toThrow();
    expect(() => parseSave(JSON.stringify({ ...raw, edits: [...raw.edits, ...raw.edits] }))).toThrow();
    expect(() => parseSave(JSON.stringify({ ...raw, edits: [[0, 0, 800, BRICK]] }))).toThrow();
    expect(() => parseSave(JSON.stringify({ ...raw, edits: [[0, 0, 0, 7]] }))).toThrow();
  });
  it('unloads the far side and remeshes only entering or newly exposed touching faces', () => {
    const world = new TerraforgeWorld();
    expect(world.chunks.size).toBe(27);
    expect(world.borders([1, -1, 0])['x+']?.[8]).toBe(0);
    expect(world.streamTo(15.99, 7.5)).toBeNull();
    const east = world.streamTo(16, 7.5)!;
    expect(east.leaving).toHaveLength(9);
    expect(east.entering).toHaveLength(9);
    expect(east.remesh).toHaveLength(27);
    expect(world.chunks.size).toBe(27);
    expect(world.block(-1, -8, 0)).toBeUndefined();
    expect(world.borders([0, -1, 0])['x-']?.[8]).toBe(0);
    expect(world.borders([1, -1, 0])['x+']?.[8]).toBe(1);
    expect(world.mine([-1, -8, 0]).message).toContain('Move closer');
    expect(world.place([-1, -8, 0], BRICK).remesh).toBeUndefined();
    expect(world.streamTo(7.5, 7.5)?.remesh).toContainEqual([1, -1, 0]);
    expect(world.borders([1, -1, 0])['x+']?.[8]).toBe(0);
  });

  it('retains and reloads distant edits without reading or mutating an unloaded sector', () => {
    const world = new TerraforgeWorld();
    world.streamTo(49, 49);
    expect(world.chunks.size).toBe(12);
    const point: VoxelPoint = [49, -10, 49];
    expect(world.block(...point)).toBe(BLOCK.STONE);
    expect(world.mine(point).remesh).toBeDefined();
    world.streamTo(-47, -47);
    expect(world.chunks.size).toBe(12);
    expect(world.block(...point)).toBeUndefined();
    expect(world.block(-49, -10, -49)).toBe(BLOCK.AIR);
    const reloaded = new TerraforgeWorld(parseSave(world.serialize()));
    expect(reloaded.block(...point)).toBeUndefined();
    for (const candidate of [world, reloaded]) {
      candidate.streamTo(49, 49);
      expect(candidate.block(...point)).toBe(BLOCK.AIR);
      expect(candidate.count(BLOCK.STONE)).toBe(1);
      expect(candidate.place(point, BLOCK.STONE).remesh).toBeDefined();
      expect(JSON.parse(candidate.serialize()).edits).toEqual([]);
    }
  });

});
