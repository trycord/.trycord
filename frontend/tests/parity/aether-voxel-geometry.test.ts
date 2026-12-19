import { expect, test } from 'vitest';
import { Color } from 'three';
import { CHUNK_VOLUME, voxelIndex } from '../../../backend/src/services/activities/voxels/chunks.mjs';
import { meshChunk } from '../../../backend/src/services/activities/voxels/mesh.mjs';
import { createVoxelGeometry } from '../../src/features/activities/aether-voxel/voxelGeometry';

test('adapts the greedy chunk once, with proper normals, material colors and bounds', () => {
  const raw = meshChunk(new Uint16Array(CHUNK_VOLUME).fill(1));
  const color = 0x9a4030;
  const geometry = createVoxelGeometry(raw, new Map([[1, color]]));
  expect(geometry.index?.count).toBe(36);
  expect(geometry.attributes.position?.count).toBe(24);
  expect(geometry.attributes.normal?.array).toEqual(Float32Array.from(raw.normals));
  expect(geometry.attributes.color?.getX(0)).toBeCloseTo(new Color(color).r);
  expect(geometry.boundingBox?.max.toArray()).toEqual([16, 16, 16]);
  geometry.dispose();
});

test('missing palette entries remain visible; an empty chunk creates no triangles', () => {
  const cells = new Uint16Array(CHUNK_VOLUME);
  const empty = createVoxelGeometry(meshChunk(cells), new Map());
  expect(empty.index?.count).toBe(0);
  expect(empty.boundingSphere?.radius).toBe(0);
  empty.dispose();
  cells[voxelIndex(0, 0, 0)] = 9;
  const unknown = createVoxelGeometry(meshChunk(cells), new Map());
  expect(unknown.attributes.color?.getX(0)).toBe(1);
  expect(unknown.attributes.color?.getY(0)).toBe(0);
  expect(unknown.attributes.color?.getZ(0)).toBe(1);
  unknown.dispose();
});

test('compact WebGL2 layout halves geometry bytes without quantizing position, normals or color', () => {
  const mesh = meshChunk(new Uint16Array(CHUNK_VOLUME).fill(1));
  const palette = new Map([[1, 0x9a4030]]);
  const portable = createVoxelGeometry(mesh, palette);
  const packed = createVoxelGeometry(mesh, palette, undefined, 'compact-webgl2');
  const bytes = (geometry: typeof portable) => geometry.index!.array.byteLength
    + Object.values(geometry.attributes).reduce((sum, attribute) => sum + attribute.array.byteLength, 0);
  expect(bytes(packed)).toBe(bytes(portable) / 2);
  expect(packed.index!.array).toEqual(Uint16Array.from(mesh.indices));
  expect(packed.attributes.position!.array).toEqual(Uint8Array.from(mesh.positions));
  expect(packed.attributes.normal!.normalized).toBe(true);
  for (let i = 0; i < mesh.normals.length / 3; i++)
    expect([packed.attributes.normal!.getX(i), packed.attributes.normal!.getY(i), packed.attributes.normal!.getZ(i)])
      .toEqual(Array.from(mesh.normals.slice(i * 3, i * 3 + 3)));
  expect(packed.attributes.color!.array).toEqual(portable.attributes.color!.array);
  expect(packed.boundingBox).toEqual(portable.boundingBox);
  expect(packed.boundingSphere).toEqual(portable.boundingSphere);
  portable.dispose();
  packed.dispose();
});

test('out-of-domain coordinates preserve portable precision rather than silently truncating', () => {
  const mesh = meshChunk(new Uint16Array(CHUNK_VOLUME).fill(1));
  mesh.positions[0] = 0.125;
  const geometry = createVoxelGeometry(mesh, new Map(), undefined, 'compact-webgl2');
  expect(geometry.attributes.position!.getX(0)).toBe(.125);
  expect(geometry.attributes.normal!.normalized).toBe(false);
  expect(geometry.index!.array).toBeInstanceOf(Uint32Array);
  geometry.dispose();
});
