import { AmbientLight, Color, DirectionalLight, Mesh, MeshLambertMaterial, PerspectiveCamera, Scene } from 'three';
import { BLOCK, CHUNK_VOLUME, generateChunk, voxelIndex } from '../../../backend/src/services/activities/voxels/chunks.mjs';
import { LoadedVoxelChunks, raycastVoxel } from '../../../backend/src/services/activities/voxels/query.mjs';
import { openAetherThreeRenderer } from '../../src/features/activities/clientThreeRenderer';
import { VoxelMeshQueue } from '../../src/features/activities/aether-voxel/VoxelMeshQueue';
import { createVoxelGeometry } from '../../src/features/activities/aether-voxel/voxelGeometry';

async function run() {
  const view = document.querySelector<HTMLElement>('#viewport')!;
  const renderer = await openAetherThreeRenderer(view, { backend: 'webgl2' });
  const scene = new Scene();
  scene.background = new Color(0x12141a);
  const camera = new PerspectiveCamera(45, 1, 0.1, 25);
  camera.position.set(0.5, 0.5, 4);
  camera.lookAt(0.5, 0.5, 0.5);
  renderer.resize(256, 256, 1);
  const material = new MeshLambertMaterial({ vertexColors: true });
  const light = new DirectionalLight(0xffefd8, 2.4);
  light.position.set(1, 2, 4);
  scene.add(light, new AmbientLight(0xbbd8ff, .5));
  const palette = new Map<number, number>([[BLOCK.STONE, 0xee2906], [BLOCK.ORE, 0x126bfa]]);
  const world = new LoadedVoxelChunks({ capacity: 1 });
  const cells = new Uint16Array(CHUNK_VOLUME);
  cells[voxelIndex(0, 0, 0)] = BLOCK.STONE;
  world.load(0, 0, 0, cells);
  const queue = new VoxelMeshQueue(1);
  let current: Mesh | undefined;
  async function renderChunk(label: string): Promise<number[]> {
    const snapshot = world.snapshot(0, 0, 0)!;
    const job = await queue.request({ coord: [0, 0, 0], source: 'cells', cells: snapshot });
    if (job?.mesh.quadCount !== 6) throw new Error('Expected one six-quad greedy mesh');
    if (current) { scene.remove(current); current.geometry.dispose(); }
    const gl = renderer.canvas.getContext('webgl2')!;
    const read = () => {
      const pixels = new Uint8Array(256 * 256 * 4);
      renderer.render(scene, camera);
      gl.readPixels(0, 0, 256, 256, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      if (gl.getError() !== gl.NO_ERROR) throw new Error('WebGL2 readback failed');
      return pixels;
    };
    const portable = new Mesh(createVoxelGeometry(job.mesh, palette), material);
    scene.add(portable);
    const expected = read();
    scene.remove(portable);
    portable.geometry.dispose();
    current = new Mesh(createVoxelGeometry(job.mesh, palette, undefined, 'compact-webgl2'), material);
    scene.add(current);
    const got = read();
    if (got.some((channel, index) => channel !== expected[index])) throw new Error('Compact WebGL2 frame changed');
    const rgba = new Uint8Array(4);
    gl.readPixels(128, 128, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, rgba);
    if (gl.getError() !== gl.NO_ERROR) throw new Error('WebGL2 readback failed');
    const image = new Image(256, 256);
    image.alt = label;
    image.src = renderer.canvas.toDataURL('image/png');
    await image.decode();
    const figure = document.createElement('figure');
    const caption = document.createElement('figcaption');
    caption.textContent = label;
    figure.append(image, caption);
    document.querySelector('#evidence')!.append(figure);
    return Array.from(rgba);
  }
  try {
    const before = await renderChunk('Before · stone');
    if (!(before[0]! > before[2]! + 90)) throw new Error('First palette color not drawn: ' + before);
    const picked = raycastVoxel(world.getBlock.bind(world), [0.5, 0.5, 4], [0, 0, -1], 8);
    if (picked.status !== 'hit' || picked.id !== BLOCK.STONE || picked.normal?.[2] !== 1) {
      throw new Error('Rendered chunk could not be picked');
    }
    const edit = world.editBlock(...picked.cell, BLOCK.ORE);
    if (edit.status !== 'changed' || edit.remesh.length !== 1) throw new Error('Edit did not invalidate chunk');
    const after = await renderChunk('After · ore');
    if (!(after[2]! > after[0]! + 90)) throw new Error('Changed palette color not drawn: ' + after);
    let originalBytes = 0, compactBytes = 0, triangles = 0;
    for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) {
      const job = await queue.request({ coord: [x,y,z], source: 'cells', cells: generateChunk(817, x, y, z) });
      if (!job) throw new Error('Benchmark chunk missing');
      const original = createVoxelGeometry(job.mesh, palette);
      const packed = createVoxelGeometry(job.mesh, palette, undefined, 'compact-webgl2');
      const bytes = (geometry: typeof packed) => geometry.index!.array.byteLength
        + Object.values(geometry.attributes).reduce((sum, attribute) => sum + attribute.array.byteLength, 0);
      originalBytes += bytes(original);
      compactBytes += bytes(packed);
      triangles += job.mesh.quadCount * 2;
      original.dispose();
      packed.dispose();
    }
    if (!originalBytes || compactBytes * 2 !== originalBytes) throw new Error('Packed byte reduction regressed');
    document.querySelector('#result')!.textContent = 'PASS: Aether WebGL2 compared two pixel-identical compact/portable lit frames, '
      + 'then picked, edited and remeshed. 27 seeded chunks, ' + triangles + ' triangles: '
      + originalBytes + ' portable bytes vs ' + compactBytes + ' compact bytes (attributes and indices).';
  } finally {
    current?.geometry.dispose();
    material.dispose();
    queue.dispose();
    renderer.dispose();
  }
}

void run().catch(error => {
  document.querySelector('#result')!.textContent = 'FAIL: ' + String(error);
});
