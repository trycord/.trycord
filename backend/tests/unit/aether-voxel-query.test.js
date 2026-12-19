const { test, before } = require('node:test');
const assert = require('node:assert/strict');

let BLOCK, CHUNK_VOLUME, decodeChunk, encodeChunk, LoadedVoxelChunks, raycastVoxel;
before(async () => {
  ({ BLOCK, CHUNK_VOLUME, decodeChunk, encodeChunk } = await import('../../src/services/activities/voxels/chunks.mjs'));
  ({ LoadedVoxelChunks, raycastVoxel } = await import('../../src/services/activities/voxels/query.mjs'));
});

const blank = () => new Uint16Array(CHUNK_VOLUME);

test('loaded chunks are bounded, isolated from caller buffers, and have explicit absence', () => {
  const world = new LoadedVoxelChunks({ capacity: 1 });
  const cells = blank();
  world.load(-1, 0, 0, cells);
  cells.fill(BLOCK.STONE);
  assert.equal(world.getBlock(-16, 0, 0), BLOCK.AIR);
  world.snapshot(-1, 0, 0).fill(BLOCK.ORE);
  assert.equal(world.getBlock(-1, 15, 15), BLOCK.AIR);
  assert.equal(world.getBlock(0, 0, 0), undefined);
  assert.throws(() => world.load(0, 0, 0, blank()), /limit reached/);
  assert.deepEqual(world.editBlock(0, 0, 0, BLOCK.ORE), { status: 'unloaded' });
  assert.equal(world.unload(-1, 0, 0), true);
  assert.equal(world.size, 0);
});

test('border edits invalidate only loaded face neighbors and survive a snapshot round trip', () => {
  const world = new LoadedVoxelChunks();
  for (const coord of [[-1, 0, 0], [0, 0, 0], [-1, -1, 0], [0, -1, 0]]) world.load(...coord, blank());
  assert.deepEqual(world.editBlock(-1, 0, 0, BLOCK.ORE), {
    status: 'changed', previous: BLOCK.AIR, remesh: [[-1, 0, 0], [0, 0, 0], [-1, -1, 0]],
  });
  assert.deepEqual(world.editBlock(-1, 0, 0, BLOCK.STONE), {
    status: 'changed', previous: BLOCK.ORE, remesh: [[-1, 0, 0]],
  });
  assert.deepEqual(world.editBlock(-1, 0, 0, BLOCK.STONE), { status: 'unchanged', previous: BLOCK.STONE });
  const restored = new LoadedVoxelChunks();
  restored.load(-1, 0, 0, decodeChunk(encodeChunk(world.snapshot(-1, 0, 0))));
  assert.equal(restored.getBlock(-1, 0, 0), BLOCK.STONE);
});

test('ray hits the first solid cell across a negative chunk boundary using physical reach', () => {
  const world = new LoadedVoxelChunks();
  world.load(-1, 0, 0, blank());
  world.load(0, 0, 0, blank());
  world.editBlock(1, 0, 0, BLOCK.ORE);
  const sample = world.getBlock.bind(world);
  assert.deepEqual(raycastVoxel(sample, [-0.5, 0.5, 0.5], [10, 0, 0], 1.49), { status: 'miss' });
  assert.deepEqual(raycastVoxel(sample, [-0.5, 0.5, 0.5], [10, 0, 0], 1.5), {
    status: 'hit', cell: [1, 0, 0], id: BLOCK.ORE, normal: [-1, 0, 0], distance: 1.5,
  });
  world.unload(0, 0, 0);
  assert.deepEqual(raycastVoxel(sample, [-0.5, 0.5, 0.5], [1, 0, 0], 4), {
    status: 'unloaded', cell: [0, 0, 0], distance: 0.5,
  });
});

test('DDA treats a negative boundary, exact corner, and origin inside a block consistently', () => {
  const world = new LoadedVoxelChunks();
  world.load(0, 0, 0, blank());
  world.editBlock(1, 0, 0, BLOCK.STONE);
  world.editBlock(1, 1, 0, BLOCK.ORE);
  const sample = world.getBlock.bind(world);
  const corner = raycastVoxel(sample, [0.5, 0.5, 0.5], [1, 1, 0], 2);
  assert.equal(corner.status, 'hit');
  assert.deepEqual(corner.cell, [1, 1, 0]);
  assert.deepEqual(corner.normal, [-1, 0, 0]);
  assert.deepEqual(raycastVoxel(sample, [2, 0.5, 0.5], [-1, 0, 0], 2), {
    status: 'hit', cell: [1, 0, 0], id: BLOCK.STONE, normal: null, distance: 0,
  });
  assert.throws(() => raycastVoxel(sample, [0, 0, 0], [0, 0, 0], 1), /nonzero/);
  assert.throws(() => raycastVoxel(sample, [0, 0, 0], [1, 0, 0], Infinity), /reach/);
  assert.throws(() => raycastVoxel(sample, Array(3), [1, 0, 0], 1), /finite vectors/);
});
