export type VoxelPoint = [number, number, number];
export type EditResult = { status: 'unloaded' } | { status: 'unchanged'; previous: number }
  | { status: 'changed'; previous: number; remesh: VoxelPoint[] };
export class LoadedVoxelChunks {
  constructor(options?: { capacity?: number });
  get size(): number;
  load(x: number, y: number, z: number, cells: Uint16Array): void;
  unload(x: number, y: number, z: number): boolean;
  snapshot(x: number, y: number, z: number): Uint16Array | undefined;
  getBlock(x: number, y: number, z: number): number | undefined;
  editBlock(x: number, y: number, z: number, id: number): EditResult;
}
export function raycastVoxel(getBlock: (x: number, y: number, z: number) => number | undefined,
  origin: Readonly<VoxelPoint>, direction: Readonly<VoxelPoint>, reach: number):
  { status: 'miss' } | { status: 'unloaded'; cell: VoxelPoint; distance: number }
  | { status: 'hit'; id: number; cell: VoxelPoint; distance: number; normal: VoxelPoint | null };
