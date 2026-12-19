// Greedy opaque meshing. Neighbor samples are advisory geometry, never authority.
import { CHUNK_SIZE as S, assertChunk } from './chunks.mjs';

export function meshChunk(cells, outside = () => 0) {
  assertChunk(cells);
  const positions = [], normals = [], indices = [], materials = [];
  const mask = new Int32Array(S * S);
  const p = [0, 0, 0];
  const sample = (axis, coordinate) => {
    p[axis] = coordinate;
    if (coordinate < 0 || coordinate >= S) return outside(...p) !== 0;
    return cells[p[0] + S * (p[1] + S * p[2])];
  };
  for (let d = 0; d < 3; d++) {
    const u = (d + 1) % 3, v = (d + 2) % 3;
    for (let cut = 0; cut <= S; cut++) {
      for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
        p[u] = i; p[v] = j;
        const a = sample(d, cut - 1), b = sample(d, cut);
        mask[i + j*S] = a && !b && cut > 0 ? a : b && !a && cut < S ? -b : 0;
      }
      for (let j = 0; j < S; j++) for (let i = 0; i < S;) {
        const face = mask[i + j*S];
        if (!face) { i++; continue; }
        let w = 1, h = 1;
        while (i+w < S && mask[i+w+j*S] === face) w++;
        height: while (j+h < S) {
          for (let k = 0; k < w; k++) if (mask[i+k+(j+h)*S] !== face) break height;
          h++;
        }
        const start = positions.length / 3;
        const p0 = [0, 0, 0], n = [0, 0, 0];
        p0[d] = cut; p0[u] = i; p0[v] = j;
        n[d] = Math.sign(face);
        for (const [du, dv] of [[0,0],[w,0],[w,h],[0,h]]) {
          const corner = p0.slice(); corner[u] += du; corner[v] += dv;
          positions.push(...corner); normals.push(...n); materials.push(Math.abs(face));
        }
        if (face > 0) indices.push(start,start+1,start+2,start,start+2,start+3);
        else indices.push(start,start+2,start+1,start,start+3,start+2);
        for (let row = 0; row < h; row++) mask.fill(0, i+(j+row)*S, i+w+(j+row)*S);
        i += w;
      }
    }
  }
  return {
    positions: Float32Array.from(positions), normals: Int8Array.from(normals),
    indices: Uint32Array.from(indices), materials: Uint16Array.from(materials),
    quadCount: indices.length / 6,
  };
}
