const {test, before} = require('node:test');
const assert = require('node:assert/strict');
let generateChunk, splitVoxel, encodeChunk, decodeChunk, voxelIndex, S, N, meshChunk;
before(async () => {
  ({generateChunk, splitVoxel, encodeChunk, decodeChunk, voxelIndex, CHUNK_SIZE: S, CHUNK_VOLUME: N}
    = await import('../../src/services/activities/voxels/chunks.mjs'));
  ({meshChunk} = await import('../../src/services/activities/voxels/mesh.mjs'));
});

test('seeded terrain is repeatable out of order and works in negative chunks', () => {
  const block = generateChunk(867, -3, 1, 7);
  generateChunk(867, 2, -1, 0);
  assert.deepEqual(block, generateChunk(867, -3, 1, 7));
  assert.notDeepEqual(block, generateChunk(868, -3, 1, 7));
  assert.ok(block.some(id => id > 0) && block.some(id => id === 0));
  assert.deepEqual(splitVoxel(-1), {chunk: -1, local: 15});
  assert.deepEqual(splitVoxel(-16), {chunk: -1, local: 0});
  assert.deepEqual(splitVoxel(-17), {chunk: -2, local: 15});
  assert.throws(() => generateChunk(867, 0, 0.1, 0));
});

test('one solid chunk becomes six quads; an adjacent chunk hides exactly one wall', () => {
  assert.equal(meshChunk(new Uint16Array(N)).quadCount, 0);
  const solid = new Uint16Array(N).fill(1);
  assert.equal(meshChunk(solid).quadCount, 6);
  assert.equal(meshChunk(solid, x => Number(x === S)).quadCount, 5);
  assert.equal(meshChunk(new Uint16Array(N), x => Number(x === S)).quadCount, 0);
  assert.equal(meshChunk(solid, () => 1).quadCount, 0);
  const halves = solid.slice();
  for (let z=0;z<S;z++) for (let y=0;y<S;y++) for (let x=0;x<S/2;x++) halves[voxelIndex(x,y,z)] = 2;
  const mesh = meshChunk(halves);
  assert.equal(mesh.quadCount, 10);
  assert.deepEqual([...new Set(mesh.materials)].sort(), [1,2]);
});

test('outward winding and exact exposed area match a brute-force voxel surface', () => {
  const cells = generateChunk(102, 3, 1, -4);
  const sample = (x,y,z) => [x,y,z].some(n => n < 0 || n >= S) ? 0 : cells[voxelIndex(x,y,z)];
  const directions = [[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]];
  let expected = 0;
  for(let z=0;z<S;z++) for(let y=0;y<S;y++) for(let x=0;x<S;x++)
    if(sample(x,y,z)) for(const [a,b,c] of directions) if(!sample(x+a,y+b,z+c)) expected++;
  const {indices, positions, normals} = meshChunk(cells);
  let actual = 0;
  for (let i=0;i<indices.length;i+=3) {
    const [a,b,c]=Array.from(indices.slice(i,i+3), n=> n*3);
    const [u,v,w]=[0,1,2].map(j=>positions[b+j]-positions[a+j]);
    const [x,y,z]=[0,1,2].map(j=>positions[c+j]-positions[a+j]);
    const dot = (v*z-w*y)*normals[a] + (w*x-u*z)*normals[a+1] + (u*y-v*x)*normals[a+2];
    assert.ok(dot > 0);
    actual += dot/2;
  }
  assert.equal(actual, expected);
});

test('versioned binary snapshots round-trip an edited chunk and bound invalid input', () => {
  const cells = generateChunk(123, 1, 0, -1);
  cells[0] = 0;
  cells[423] = 52;
  const packed = encodeChunk(cells);
  const padded = new Uint8Array(packed.length + 2);
  padded.set(packed, 1);
  assert.deepEqual(decodeChunk(padded.subarray(1,-1)), cells);
  assert.equal(encodeChunk(new Uint16Array(N)).byteLength, 5);
  assert.throws(() => decodeChunk(packed.slice(0,-4)));
  assert.throws(() => decodeChunk(new Uint8Array([99,0,16,0,0])));
  assert.throws(() => decodeChunk(new Uint8Array([1,0,0,0,0])));
  assert.throws(() => decodeChunk(new Uint8Array([1,1,16,0,0])));
});
