import { BufferAttribute, BufferGeometry, Color } from 'three';
import { CHUNK_SIZE } from '../../../../../backend/src/services/activities/voxels/chunks.mjs';
import type { AetherVoxelMesh } from '../../../../../backend/src/services/activities/voxels/mesh.mjs';

/**
 * One indexed draw geometry per opaque chunk, not one object per block.
 * Palette values are sRGB hex; Three attributes contain linear RGB.
 * The caller owns material choice, chunk translation, and disposal.
 */
export function createVoxelGeometry(
  mesh: AetherVoxelMesh,
  palette: ReadonlyMap<number, number>,
  fallbackColor = 0xff00ff,
  layout: 'portable' | 'compact-webgl2' = 'portable',
): BufferGeometry {
  const count = mesh.materials.length;
  if (mesh.positions.length !== count * 3 || mesh.normals.length !== count * 3
    || count !== mesh.quadCount * 4 || mesh.indices.length !== mesh.quadCount * 6) {
    throw new RangeError('Inconsistent Aether voxel mesh arrays');
  }
  const colors = new Float32Array(count * 3);
  const known = new Map<number, Color>();
  for (let i = 0; i < count; i++) {
    const id = mesh.materials[i]!;
    let color = known.get(id);
    if (!color) { color = new Color(palette.get(id) ?? fallbackColor); known.set(id, color); }
    color.toArray(colors, i * 3);
  }
  const geometry = new BufferGeometry();
  // WebGL2 supports unnormalized unsigned-byte position triples and signed
  // normalized byte normals. Both are lossless for integer chunk coordinates
  // and axis-aligned normals. Leave the portable layout for other backends.
  const compact = layout === 'compact-webgl2'
    && mesh.positions.every(value => Number.isInteger(value) && value >= 0 && value <= CHUNK_SIZE)
    && mesh.normals.every(value => value >= -1 && value <= 1);
  // Reserve 0xffff, WebGL2's fixed primitive-restart index.
  const narrowIndices = compact && count <= 65535 && mesh.indices.every(index => index < count);
  geometry.setIndex(new BufferAttribute(narrowIndices ? Uint16Array.from(mesh.indices) : mesh.indices, 1));
  geometry.setAttribute('position', new BufferAttribute(compact ? Uint8Array.from(mesh.positions) : mesh.positions, 3));
  geometry.setAttribute('normal', compact
    ? new BufferAttribute(Int8Array.from(mesh.normals, value => value * 127), 3, true)
    : new BufferAttribute(Float32Array.from(mesh.normals), 3));
  geometry.setAttribute('color', new BufferAttribute(colors, 3));
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}
