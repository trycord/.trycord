import { describe, expect, it } from 'vitest';
import { diffVoxelWindow } from '../../src/features/activities/aether-voxel/chunkWindow';

describe('Aether voxel window', () => {
  it('invalidates entering chunks and only retained axis neighbors', () => {
    const plan = diffVoxelWindow([[0, 0, 0], [1, 0, 0], [1, 1, 0], [4, 4, 4]],
      [[1, 0, 0], [1, 1, 0], [1, 0, 1], [4, 4, 4]]);
    expect(plan).toEqual({ leaving: [[0, 0, 0]], entering: [[1, 0, 1]], remesh: [[1, 0, 0], [1, 0, 1]] });
  });
});
