export interface AetherVoxelMesh {
  positions: Float32Array;
  normals: Int8Array;
  indices: Uint32Array;
  materials: Uint16Array;
  quadCount: number;
}
export function meshChunk(cells: Uint16Array, outside?: (x: number, y: number, z: number) => number): AetherVoxelMesh;
