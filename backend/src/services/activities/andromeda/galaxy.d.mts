export type GalaxyShape = 'spiral' | 'barred-spiral' | 'elliptical' | 'ring' | 'irregular' | 'clusters';
export type GalaxySeed = number | string;
export interface GalaxyOptions {
  seed: GalaxySeed;
  shape?: GalaxyShape;
  systemCount?: number;
}
export interface GalaxySystem {
  id: number;
  x: number;
  y: number;
}
export interface GalaxyLane {
  from: number;
  to: number;
}
export interface Galaxy {
  version: 1;
  seed: GalaxySeed;
  shape: GalaxyShape;
  systemCount: number;
  systems: GalaxySystem[];
  lanes: GalaxyLane[];
}
export const GALAXY_VERSION: 1;
export const GALAXY_SHAPES: readonly GalaxyShape[];
export const GALAXY_LIMITS: Readonly<{
  minSystems: number;
  maxSystems: number;
  defaultSystems: number;
  extent: number;
  minimumSeparation: number;
  maxSeedLength: number;
}>;
export function generateGalaxy(options: GalaxyOptions): Galaxy;
