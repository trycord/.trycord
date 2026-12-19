import { BLOCK, CHUNK_SIZE as SIZE, generateChunk, splitVoxel, TERRAIN_REVISION, voxelIndex } from '../../../../../backend/src/services/activities/voxels/chunks.mjs';
import { LoadedVoxelChunks, type EditResult, type VoxelPoint } from '../../../../../backend/src/services/activities/voxels/query.mjs';
import { chunkKey, diffVoxelWindow } from '../aether-voxel/chunkWindow';
import { FACE_NAMES, type ChunkBorders } from '../aether-voxel/protocol';

export const SEED = 248;
export const BRICK = 6;
export const WORLD_MIN_XZ = -48;
export const WORLD_MAX_XZ = 64;
const MAX_EDITS = 4096;
const MAX_ITEMS = 16384;
const BOTTOM = -16;
const TOP = 32;
type Edit = [x: number, y: number, z: number, id: number];
export type BlockItem = keyof typeof ITEMS;
export const ITEMS = {
  [BLOCK.STONE]: { name: 'Stone', color: 0x8894a8 },
  [BLOCK.LOAM]: { name: 'Loam', color: 0x76513e },
  [BLOCK.GRASS]: { name: 'Moss', color: 0x5c965f },
  [BLOCK.SAND]: { name: 'Sand', color: 0xcaa767 },
  [BLOCK.ORE]: { name: 'Copper ore', color: 0xd78157 },
  [BRICK]: { name: 'Forge brick', color: 0xea8b6b },
};
export const ITEM_IDS = [BLOCK.STONE, BLOCK.LOAM, BLOCK.GRASS, BLOCK.SAND, BLOCK.ORE, BRICK] as const;
export const itemName = (id: number) => isItem(id) ? ITEMS[id].name : 'Unknown';
const isItem = (value: unknown): value is BlockItem => ITEM_IDS.some(id => id === value);
const itemIndex = (id: BlockItem) => ITEM_IDS.indexOf(id);
function integer(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max;
}
function editable(x: unknown, y: unknown, z: unknown): boolean {
  return integer(x, WORLD_MIN_XZ, WORLD_MAX_XZ - 1) && integer(z, WORLD_MIN_XZ, WORLD_MAX_XZ - 1)
    && integer(y, BOTTOM + 1, TOP - 1);
}
const worldContains = (x: number, y: number, z: number) => x >= WORLD_MIN_XZ && x < WORLD_MAX_XZ
  && z >= WORLD_MIN_XZ && z < WORLD_MAX_XZ && y >= BOTTOM && y < TOP;

type Save = { version: 1; terrain: number; seed: number; items: number[]; edits: Edit[] };
export function parseSave(raw: string): Save {
  if (raw.length > 100_000) throw new RangeError('World save exceeds local budget');
  const data = JSON.parse(raw) as Partial<Save> | null;
  if (!data || data.version !== 1 || data.seed !== SEED || data.terrain !== TERRAIN_REVISION
    || !Array.isArray(data.items) || data.items.length !== ITEM_IDS.length
    || !data.items.every(item => integer(item, 0, MAX_ITEMS)) || !Array.isArray(data.edits) || data.edits.length > MAX_EDITS) {
    throw new TypeError('Unsupported Terraforge save');
  }
  const seen = new Set<string>();
  for (const edit of data.edits) {
    if (!Array.isArray(edit) || edit.length !== 4 || !editable(edit[0], edit[1], edit[2])
      || !(edit[3] === BLOCK.AIR || isItem(edit[3]))) throw new TypeError('Invalid Terraforge edit');
    const key = chunkKey([edit[0], edit[1], edit[2]]);
    if (seen.has(key)) throw new TypeError('Duplicate Terraforge edit');
    seen.add(key);
  }
  return data as Save;
}
type Change = { message: string; remesh?: VoxelPoint[] };
export class TerraforgeWorld {
  readonly chunks = new LoadedVoxelChunks({ capacity: 27 });
  private coords: VoxelPoint[] = [];
  private stock = ITEM_IDS.map(() => 0) as number[];
  private changes = new Map<string, Edit>();
  private changesByChunk = new Map<string, Map<string, Edit>>();
  private baseline = new Map<string, Uint16Array>();
  private center: [number, number] | null = null;
  constructor(save?: Save) {
    if (save) {
      this.stock = [...save.items];
      for (const [x, y, z, id] of save.edits) this.recordEdit([x, y, z], id);
    }
    this.streamTo(7.5, 7.5);
  }

  get loadedCoords(): readonly VoxelPoint[] { return this.coords; }

  /** Keep at most a 3 × 3 horizontal window with all three vertical layers. */
  streamTo(x: number, z: number) {
    if (!Number.isFinite(x) || !Number.isFinite(z)) throw new RangeError('Invalid stream center');
    const sector = (n: number) => Math.floor(Math.max(WORLD_MIN_XZ, Math.min(WORLD_MAX_XZ - 1, n)) / SIZE);
    const cx = sector(x), cz = sector(z);
    if (this.center?.[0] === cx && this.center[1] === cz) return null;
    const min = WORLD_MIN_XZ / SIZE, max = WORLD_MAX_XZ / SIZE - 1, next: VoxelPoint[] = [];
    for (let x = Math.max(min, cx - 1); x <= Math.min(max, cx + 1); x++) {
      for (let z = Math.max(min, cz - 1); z <= Math.min(max, cz + 1); z++) {
        for (let y = -1; y <= 1; y++) next.push([x, y, z]);
      }
    }
    const delta = diffVoxelWindow(this.coords, next);
    for (const point of delta.leaving) {
      this.chunks.unload(...point);
      this.baseline.delete(chunkKey(point));
    }
    for (const point of delta.entering) {
      const key = chunkKey(point), base = generateChunk(SEED, ...point);
      this.baseline.set(key, base);
      const edits = this.changesByChunk.get(key);
      const cells = edits ? base.slice() : base;
      if (edits) for (const [x, y, z, id] of edits.values()) {
        cells[voxelIndex(splitVoxel(x).local, splitVoxel(y).local, splitVoxel(z).local)] = id;
      }
      this.chunks.load(...point, cells);
    }
    this.coords = next;
    this.center = [cx, cz];
    return { ...delta, center: this.center };
  }

  private recordEdit(point: VoxelPoint, id: number | undefined) {
    const key = chunkKey(point);
    const owner = chunkKey(point.map(value => splitVoxel(value).chunk) as VoxelPoint);
    if (id === undefined) {
      this.changes.delete(key);
      const edits = this.changesByChunk.get(owner);
      edits?.delete(key);
      if (!edits?.size) this.changesByChunk.delete(owner);
    } else {
      const edit: Edit = [...point, id];
      this.changes.set(key, edit);
      let edits = this.changesByChunk.get(owner);
      if (!edits) this.changesByChunk.set(owner, edits = new Map());
      edits.set(key, edit);
    }
  }
  count(id: BlockItem) { return this.stock[itemIndex(id)] ?? 0; }

  initialBlock(x: number, y: number, z: number) {
    if (!worldContains(x, y, z)) return BLOCK.AIR;
    const a = splitVoxel(x), b = splitVoxel(y), c = splitVoxel(z);
    return this.baseline.get(chunkKey([a.chunk, b.chunk, c.chunk]))?.[voxelIndex(a.local, b.local, c.local)] ?? BLOCK.AIR;
  }

  // This is a fixed, finite map. The exterior is known air for sampling, not
  // an invitation to grow or edit chunks outside the explicit world bounds.
  block = (x: number, y: number, z: number) => worldContains(x, y, z)
    ? this.chunks.getBlock(x, y, z)
    : BLOCK.AIR;

  mine(point: VoxelPoint): Change {
    const id = this.block(...point);
    if (!editable(...point)) return { message: 'Bedrock and map edges are protected.' };
    if (id === undefined) return { message: 'Move closer to that sector.' };
    if (!isItem(id)) return { message: 'There is no block to mine.' };
    if (this.count(id) >= MAX_ITEMS) return { message: 'That inventory slot is full.' };
    const result = this.edit(point, BLOCK.AIR);
    if (!result) return { message: 'World edit budget reached.' };
    if (result.status !== 'changed') return { message: 'There is no block to mine.' };
    this.stock[itemIndex(id)] = this.count(id) + 1;
    return { message: 'Mined ' + itemName(id).toLowerCase() + '.', remesh: result.remesh };
  }

  place(point: VoxelPoint, id: BlockItem): Change {
    if (!editable(...point)) return { message: 'Choose a face inside the playable map.' };
    if (!this.count(id)) return { message: 'Mine or craft that block first.' };
    const existing = this.block(...point);
    if (existing === undefined) return { message: 'Move closer to that sector.' };
    if (existing !== BLOCK.AIR) return { message: 'That space is occupied.' };
    const result = this.edit(point, id);
    if (!result) return { message: 'World edit budget reached.' };
    if (result.status !== 'changed') return { message: 'Choose a face inside the playable map.' };
    this.stock[itemIndex(id)] = this.count(id) - 1;
    return { message: 'Placed ' + itemName(id).toLowerCase() + '.', remesh: result.remesh };
  }

  craft(): boolean {
    if (this.count(BLOCK.STONE) < 2 || this.count(BRICK) >= MAX_ITEMS) return false;
    this.stock[itemIndex(BLOCK.STONE)] = this.count(BLOCK.STONE) - 2;
    this.stock[itemIndex(BRICK)] = this.count(BRICK) + 1;
    return true;
  }

  serialize() {
    return JSON.stringify({ version: 1, terrain: TERRAIN_REVISION, seed: SEED,
      items: this.stock, edits: [...this.changes.values()] } satisfies Save);
  }

  borders(coord: VoxelPoint): ChunkBorders {
    const origin = coord.map(n => n * SIZE), borders: ChunkBorders = {};
    for (let i = 0; i < FACE_NAMES.length; i++) {
      const plane = new Uint8Array(SIZE * SIZE);
      const axis = i >> 1, u = (axis + 1) % 3, v = (axis + 2) % 3;
      const pos = [...origin] as VoxelPoint;
      pos[axis] = origin[axis]! + (i % 2 ? SIZE : -1);
      for (let b = 0; b < SIZE; b++) for (let a = 0; a < SIZE; a++) {
        pos[u] = origin[u]! + a; pos[v] = origin[v]! + b;
        plane[a + b * SIZE] = this.block(...pos) ? 1 : 0;
      }
      borders[FACE_NAMES[i]!] = plane;
    }
    return borders;
  }

  private edit(point: VoxelPoint, id: number): EditResult | undefined {
    const key = chunkKey(point);
    const original = this.initialBlock(...point);
    if (original !== id && !this.changes.has(key) && this.changes.size >= MAX_EDITS) return;
    const change = this.chunks.editBlock(...point, id);
    if (change.status === 'changed') {
      this.recordEdit(point, original === id ? undefined : id);
    }
    return change;
  }
}
