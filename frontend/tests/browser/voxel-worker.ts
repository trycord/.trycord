import { VoxelMeshQueue } from '../../src/features/activities/aether-voxel/VoxelMeshQueue';

function assert(condition: unknown, details: string): asserts condition {
  if (!condition) throw new Error(details);
}

async function run() {
  const queue = new VoxelMeshQueue(1);
  try {
    const filled = new Uint16Array(4096).fill(1);
    const plane = new Uint8Array(256).fill(1);
    const old = queue.request({ coord: [0, 0, 0], source: 'terrain', seed: 1 });
    const replaced = queue.request({ coord: [0, 0, 0], source: 'terrain', seed: 2 });
    const newJob = queue.request({ coord: [0, 0, 0], source: 'cells', cells: filled, borders: { 'x+': plane } });
    filled.fill(0); plane.fill(0);
    const overflow = queue.request({ coord: [1, 0, 0], source: 'terrain', seed: 1 })
      .then(() => false, (err: unknown) => err instanceof RangeError);
    assert(await old === null && await replaced === null, 'Superseded meshes leaked');
    assert(await overflow, 'Queue was not bounded');
    const result = await newJob;
    assert(result?.cells[0] === 1 && result.mesh.quadCount === 5, 'Edited chunk or border snapshots failed');
    assert(result.mesh.positions.length === 60 && result.mesh.indices.length === 30
      && result.mesh.materials.every(id => id === 1), 'Transferred geometry was incomplete');
    assert(filled.byteLength === 8192 && plane.byteLength === 256, 'Caller input was detached');
    const bad = await queue.request({ coord: [-1, 0, 0], source: 'terrain', seed: -1 })
      .then(() => false, (err: unknown) => err instanceof Error && err.message.includes('Seed'));
    assert(bad, 'Invalid terrain seed did not surface a worker job error');
    const generated = await queue.request({ coord: [-1, 0, 0], source: 'terrain', seed: 248 });
    assert(generated?.cells.length === 4096 && generated.mesh.quadCount > 0, 'Worker did not recover and generate terrain');
    const canceled = queue.request({ coord: [0, 0, 0], source: 'terrain', seed: 42 });
    queue.cancel([0, 0, 0]);
    assert(await canceled === null, 'Explicit cancel did not discard result');
    document.querySelector('#result')!.textContent = 'PASS: Worker transfer, cancel, queue cap, border culling and error recovery.';
  } finally { queue.dispose(); }
}

void run().catch(error => {
  document.querySelector('#result')!.textContent = 'FAIL: ' + String(error);
});
