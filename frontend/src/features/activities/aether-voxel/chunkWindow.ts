import type { VoxelPoint } from '../../../../../backend/src/services/activities/voxels/query.mjs';

export const chunkKey = (point: Readonly<VoxelPoint>) => point.join(':');

/** Plan a residency change before applying it, so callers can unload first.
 * Only retained chunks touching a changed face need new meshes. */
export function diffVoxelWindow(previous: readonly VoxelPoint[], next: readonly VoxelPoint[]) {
  const before = new Set(previous.map(chunkKey));
  const after = new Set(next.map(chunkKey));
  const leaving = previous.filter(point => !after.has(chunkKey(point)));
  const entering = next.filter(point => !before.has(chunkKey(point)));
  const dirty = new Set<string>();
  for (const [x, y, z] of [...leaving, ...entering]) {
    for (const point of [[x - 1, y, z], [x + 1, y, z], [x, y - 1, z],
      [x, y + 1, z], [x, y, z - 1], [x, y, z + 1]] as VoxelPoint[]) dirty.add(chunkKey(point));
  }
  return { leaving, entering,
    remesh: next.filter(point => !before.has(chunkKey(point)) || dirty.has(chunkKey(point))) };
}
