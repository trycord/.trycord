import { CHUNK_SIZE } from '../../../../../backend/src/services/activities/voxels/chunks.mjs';
import type { AetherVoxelMesh } from '../../../../../backend/src/services/activities/voxels/mesh.mjs';

export const FACE_NAMES = ['x-', 'x+', 'y-', 'y+', 'z-', 'z+'] as const;
export type FaceName = typeof FACE_NAMES[number];
// Each face is indexed as (u + v*size), with u=(axis+1)%3 and v=(axis+2)%3.
// Occupancy comes from the adjacent chunk's touching face. Missing means air.
export type ChunkBorders = Partial<Record<FaceName, Uint8Array>>;
export type MeshInput = {
  coord: readonly [number, number, number];
  borders?: ChunkBorders;
} & ({ source: 'terrain'; seed: number } | { source: 'cells'; cells: Uint16Array });
export type MeshResult = { cells: Uint16Array; mesh: AetherVoxelMesh };
export type MeshRequest = { id: number; input: MeshInput };
export type MeshResponse = { id: number } & ({ result: MeshResult } | { error: string });

export function copyBorders(borders?: ChunkBorders): ChunkBorders {
  const snapshot: ChunkBorders = {};
  for (const face of FACE_NAMES) {
    const plane = borders?.[face];
    if (plane === undefined) continue;
    if (!(plane instanceof Uint8Array) || plane.length !== CHUNK_SIZE ** 2) {
      throw new TypeError('Expected one voxel occupancy plane');
    }
    snapshot[face] = new Uint8Array(plane);
  }
  return snapshot;
}
