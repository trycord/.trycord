import { assertChunk, BLOCK, CHUNK_SIZE, splitVoxel, voxelIndex } from './chunks.mjs';

const key = (x, y, z) => `${x}:${y}:${z}`;
const axes = [0, 1, 2];
const MAX_RAY_REACH = 128;

function chunkKey(x, y, z) {
  for (const n of [x, y, z]) {
    if (!Number.isInteger(n)) throw new RangeError('Expected integer chunk coordinates');
    splitVoxel((Math.abs(n) + 1) * CHUNK_SIZE);
  }
  return key(x, y, z);
}

function address(x, y, z) {
  const a = splitVoxel(x), b = splitVoxel(y), c = splitVoxel(z);
  return { chunk: [a.chunk, b.chunk, c.chunk], local: [a.local, b.local, c.local] };
}

// Stream ownership stays with the caller. Missing chunks are unknown, not air.
export class LoadedVoxelChunks {
  #chunks = new Map();
  #capacity;

  constructor({ capacity = 256 } = {}) {
    if (!Number.isInteger(capacity) || capacity < 1 || capacity > 4096) throw new RangeError('Invalid loaded voxel chunk limit');
    this.#capacity = capacity;
  }

  get size() { return this.#chunks.size; }

  load(x, y, z, cells) {
    const k = chunkKey(x, y, z);
    assertChunk(cells);
    if (!this.#chunks.has(k) && this.size >= this.#capacity) throw new RangeError('Loaded voxel chunk limit reached');
    this.#chunks.set(k, cells.slice());
  }

  unload(x, y, z) { return this.#chunks.delete(chunkKey(x, y, z)); }

  snapshot(x, y, z) { return this.#chunks.get(chunkKey(x, y, z))?.slice(); }

  getBlock(x, y, z) {
    const { chunk, local } = address(x, y, z);
    return this.#chunks.get(key(...chunk))?.[voxelIndex(...local)];
  }

  // This changes loaded data only. It does not imply persistence or authorization.
  editBlock(x, y, z, id) {
    if (!Number.isInteger(id) || id < 0 || id > 0xffff) throw new RangeError('Invalid voxel block id');
    const { chunk, local } = address(x, y, z);
    const cells = this.#chunks.get(key(...chunk));
    if (!cells) return { status: 'unloaded' };
    const index = voxelIndex(...local), previous = cells[index];
    if (previous === id) return { status: 'unchanged', previous };
    cells[index] = id;
    const remesh = [chunk];
    if ((previous === BLOCK.AIR) !== (id === BLOCK.AIR)) for (const axis of axes) {
      const delta = local[axis] === 0 ? -1 : local[axis] === CHUNK_SIZE - 1 ? 1 : 0;
      if (!delta) continue;
      const neighbor = [...chunk];
      neighbor[axis] += delta;
      if (this.#chunks.has(key(...neighbor))) remesh.push(neighbor);
    }
    return { status: 'changed', previous, remesh };
  }
}

function finiteVector(value) {
  return Array.isArray(value) && value.length === 3 && axes.every(i => Number.isFinite(value[i]));
}

// Grid DDA uses normalized distance. A corner tie enters only the cell with
// nonzero interior along the ray; X, then Y, then Z breaks ties for hit face.
export function raycastVoxel(getBlock, origin, direction, reach) {
  if (typeof getBlock !== 'function' || !finiteVector(origin) || !finiteVector(direction)) {
    throw new TypeError('Expected a voxel sampler and two finite vectors');
  }
  if (!Number.isFinite(reach) || reach < 0 || reach > MAX_RAY_REACH) throw new RangeError('Voxel ray reach out of range');
  const length = Math.hypot(...direction);
  if (!Number.isFinite(length) || length === 0) throw new RangeError('Expected nonzero finite ray direction');
  const unit = direction.map(n => n / length);
  const step = unit.map(Math.sign);
  const cell = origin.map((n, i) => Math.floor(n) - Number(Number.isInteger(n) && step[i] < 0));
  const next = unit.map((d, i) => d > 0 ? (cell[i] + 1 - origin[i]) / d
    : d < 0 ? (cell[i] - origin[i]) / d : Infinity);
  const increment = unit.map(d => d === 0 ? Infinity : 1 / Math.abs(d));
  let distance = 0, normal = null;
  while (true) {
    const id = getBlock(...cell);
    if (id === undefined) return { status: 'unloaded', cell, distance };
    if (id !== BLOCK.AIR) return { status: 'hit', id, cell, normal, distance };
    distance = Math.min(...next);
    if (distance > reach) return { status: 'miss' };
    normal = [0, 0, 0];
    let face = false;
    for (const i of axes) {
      if (next[i] !== distance) continue;
      cell[i] += step[i];
      next[i] += increment[i];
      if (!face) { normal[i] = -step[i]; face = true; }
    }
  }
}
