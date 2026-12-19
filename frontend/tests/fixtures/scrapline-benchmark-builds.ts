import type {ScraplineBlueprint, ScraplinePart} from '../../src/features/activities/scraplineAssembly';

function part(kind: ScraplinePart['kind'], x = 0, y = 0, z = 0, rotation = 0, paint = 0): ScraplinePart {
  return {kind, x, y, z, rotation, paint};
}

/** Fresh v1 sources for projection and physics-parity checks; not v2 save files. */
export function scraplineFunctionalBenchFixtures(): Record<'scout' | 'hover' | 'fixedWing', ScraplineBlueprint> {
  return {
    scout: [
      part('core'), part('beam', 0, 0, 1, 0, 1), part('battery', 0, 1, 0),
      part('wheel', -1, 0, 0), part('wheel', 1, 0, 0),
      part('wheel', -1, 0, 1), part('wheel', 1, 0, 1),
    ],
    hover: [
      part('core'), part('battery', 0, 1, 0), part('hover', -1, 0, 0), part('hover', 1, 0, 0),
    ],
    fixedWing: [
      part('core'), part('battery', 0, 1, 0), part('wing', -1, 0, 0), part('wing', 1, 0, 0),
      part('thruster', 0, 0, -1),
    ],
  };
}

export const SCRAPLINE_OCCUPANCY_FIXTURE_SIZES = [250, 500, 1000, 2000, 5000] as const;
type OccupancyFixtureSize = typeof SCRAPLINE_OCCUPANCY_FIXTURE_SIZES[number];

/** One retained 2×2×2 core plus these connected single-cell anchors. */
export function scraplineOccupancyBenchAnchors(totalParts: OccupancyFixtureSize) {
  const edge = 16;
  return Array.from({length: totalParts - 1}, (_, i) => ({
    x: i % edge,
    y: 2 + Math.floor(i / (edge * edge)),
    z: Math.floor(i / edge) % edge,
  }));
}
