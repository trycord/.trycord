// Shared Aether voxel data, usable from Node, a browser or a Web Worker.
// Terrain revision must be pinned in any persisted world before changing it.
export const CHUNK_SIZE = 16;
export const CHUNK_VOLUME = CHUNK_SIZE ** 3;
export const TERRAIN_REVISION = 1;
export const BLOCK = Object.freeze({ AIR: 0, STONE: 1, LOAM: 2, GRASS: 3, SAND: 4, ORE: 5 });
const S = CHUNK_SIZE;
const MAX_CELL = 16_000_000;

function axis(value, limit = MAX_CELL) {
  if (!Number.isSafeInteger(value) || Math.abs(value) > limit) throw new RangeError('Voxel coordinate out of range');
  return value;
}

export function splitVoxel(value) {
  const block = axis(value);
  const chunk = Math.floor(block / S);
  return { chunk, local: block - chunk * S };
}

export function voxelIndex(x, y, z) {
  if ([x, y, z].some(n => !Number.isInteger(n) || n < 0 || n >= S)) throw new RangeError('Expected chunk-local coordinates');
  return x + S * (y + S * z);
}

export function assertChunk(cells) {
  if (!(cells instanceof Uint16Array) || cells.length !== CHUNK_VOLUME) throw new TypeError('Expected one Uint16 voxel chunk');
}

function mix(n) {
  n = Math.imul(n ^ (n >>> 16), 0x7feb352d);
  n = Math.imul(n ^ (n >>> 15), 0x846ca68b);
  return (n ^ (n >>> 16)) >>> 0;
}
function hash(seed, x, y, z) {
  return mix(seed ^ Math.imul(x, 0x1f123bb5) ^ Math.imul(y, 0x42c31b61) ^ Math.imul(z, 0x5f356495));
}
function noise(seed, x, z, scale) {
  const cornerX = Math.floor(x / scale), cornerZ = Math.floor(z / scale);
  const tx = x - cornerX * scale, tz = z - cornerZ * scale;
  const at = (dx, dz) => hash(seed, cornerX + dx, 0, cornerZ + dz) & 255;
  return Math.floor((at(0, 0) * (scale-tx) * (scale-tz) + at(1, 0) * tx * (scale-tz)
    + at(0, 1) * (scale-tx) * tz + at(1, 1) * tx * tz) / scale ** 2);
}

export function generateChunk(seed, cx, cy, cz) {
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) throw new RangeError('Seed must be an unsigned 32-bit integer');
  const bound = MAX_CELL / S - 1;
  const ox = axis(cx, bound) * S, oy = axis(cy, bound) * S, oz = axis(cz, bound) * S;
  const cells = new Uint16Array(CHUNK_VOLUME);
  for (let z = 0; z < S; z++) for (let x = 0; x < S; x++) {
    const wx = ox + x, wz = oz + z;
    const h = Math.floor(noise(seed, wx, wz, 64) / 10 + noise(seed ^ 8179, wx, wz, 16) / 36) - 5;
    for (let y = 0; y < S; y++) {
      const wy = oy + y;
      if (wy > h) continue;
      const depth = h - wy;
      cells[x + S * (y + S * z)] = depth === 0 ? (h < 5 ? BLOCK.SAND : BLOCK.GRASS)
        : depth <= 3 ? BLOCK.LOAM
          : (hash(seed, wx, wy, wz) % 79 === 0 ? BLOCK.ORE : BLOCK.STONE);
    }
  }
  return cells;
}

// A bounded format: version 1 + little-endian (run length, block id) pairs.
// Only use it for complete snapshots; network deltas are a different format.
export function encodeChunk(cells) {
  assertChunk(cells);
  const bytes = new Uint8Array(1 + CHUNK_VOLUME * 4);
  const view = new DataView(bytes.buffer);
  bytes[0] = 1;
  let offset = 1;
  for (let start = 0; start < cells.length;) {
    let end = start + 1;
    while (end < cells.length && cells[end] === cells[start]) end++;
    view.setUint16(offset, end - start, true);
    view.setUint16(offset + 2, cells[start], true);
    offset += 4;
    start = end;
  }
  return bytes.slice(0, offset);
}

export function decodeChunk(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length < 5 || bytes.length > 1 + CHUNK_VOLUME * 4
    || (bytes.length - 1) % 4 !== 0 || bytes[0] !== 1) throw new TypeError('Invalid voxel snapshot');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const cells = new Uint16Array(CHUNK_VOLUME);
  let index = 0;
  for (let offset = 1; offset < bytes.length; offset += 4) {
    const run = view.getUint16(offset, true);
    if (!run || index + run > CHUNK_VOLUME) throw new RangeError('Invalid voxel run');
    cells.fill(view.getUint16(offset + 2, true), index, index + run);
    index += run;
  }
  if (index !== CHUNK_VOLUME) throw new RangeError('Incomplete voxel snapshot');
  return cells;
}
