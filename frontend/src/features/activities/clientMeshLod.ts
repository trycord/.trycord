import type { ClientQuality } from './clientRenderQuality';

export type MeshDetail = 0 | 1 | 2;
const cap: Record<ClientQuality, MeshDetail> = {
  potato: 0, low: 0, medium: 1, high: 2, ultra: 2, adaptive: 1,
};

/** Pick geometry substitutions; let camera travel cross a deadband before switching back. */
export function createMeshLod({ near, mid, hysteresis }: {
  near: number; mid: number; hysteresis: number;
}) {
  let previous: MeshDetail | undefined;
  return {
    reset() { previous = undefined; },
    select(distance: number, quality: ClientQuality): MeshDetail {
      const d = Number.isFinite(distance) ? Math.max(0, distance) : Infinity;
      let ideal: MeshDetail;
      if (previous === 2) ideal = d > mid + hysteresis ? 0 : d > near + hysteresis ? 1 : 2;
      else if (previous === 1) ideal = d < near - hysteresis ? 2 : d > mid + hysteresis ? 0 : 1;
      else if (previous === 0) ideal = d < near - hysteresis ? 2 : d < mid - hysteresis ? 1 : 0;
      else ideal = d < near ? 2 : d < mid ? 1 : 0;
      previous = ideal;
      return Math.min(cap[quality], ideal) as MeshDetail;
    },
  };
}
