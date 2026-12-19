// Browser-side draw data only. Authoritative simulation state stays with the
// activity; a renderer consumes a snapshot of geometry and camera position.
export type ScenePoint = { x: number; y: number; z: number };
export type SceneMaterialLayer = 1 | 2 | 3 | 4 | 5 | 6 | 7;
export type SceneFace = {
  points: ScenePoint[];
  color: string;
  normal?: ScenePoint;
  vertexNormals?: readonly ScenePoint[];
  details?: SceneFace[];
  mark?: string;
  emissive?: boolean;
  material?: SceneMaterialLayer;
};
export type SceneCamera = { player: ScenePoint; yaw: number; pitch: number };

/** One bounded, optional fill light for client presentation only. RGB is normalized. */
export type SceneFillLight = {
  position: ScenePoint;
  color: readonly [number, number, number];
  radius: number;
  strength: number;
};
