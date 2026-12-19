import { generateChunk, CHUNK_SIZE as SIZE } from '../../../../../backend/src/services/activities/voxels/chunks.mjs';
import { meshChunk } from '../../../../../backend/src/services/activities/voxels/mesh.mjs';
import { FACE_NAMES, type MeshRequest, type MeshResponse } from './protocol';

const scope = self as unknown as {
  onmessage: ((event: MessageEvent<MeshRequest>) => void) | null;
  postMessage(response: MeshResponse, transfer?: Transferable[]): void;
};

scope.onmessage = ({ data: { id, input } }) => {
  try {
    const cells = input.source === 'terrain' ? generateChunk(input.seed, ...input.coord) : input.cells;
    const mesh = meshChunk(cells, (x, y, z) => {
      const xyz = [x, y, z];
      const axis = xyz.findIndex(n => n < 0 || n >= SIZE);
      const face = FACE_NAMES[axis * 2 + Number(xyz[axis]! >= SIZE)]!;
      const u = xyz[(axis + 1) % 3]!, v = xyz[(axis + 2) % 3]!;
      return input.borders?.[face]?.[u + v * SIZE] ?? 0;
    });
    scope.postMessage({ id, result: { cells, mesh } }, [
      cells.buffer as ArrayBuffer, mesh.positions.buffer as ArrayBuffer, mesh.normals.buffer as ArrayBuffer,
      mesh.indices.buffer as ArrayBuffer, mesh.materials.buffer as ArrayBuffer,
    ]);
  } catch (error) {
    scope.postMessage({ id, error: error instanceof Error ? error.message : 'Voxel mesh job failed' });
  }
};
