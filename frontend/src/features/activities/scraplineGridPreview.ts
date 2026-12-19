import {
  inspectScraplineBlueprint, normalizeScraplineBlueprint, parseScraplineBlueprint,
  SCRAPLINE_MAX_PARTS, scraplineParts, type ScraplineBlueprint, type ScraplinePart, type ScraplinePoint,
} from './scraplineAssembly';
import {SCRAPLINE_CELL_METRES} from './scraplineSimulation';

export const SCRAPLINE_HALF_GRID_METRES = SCRAPLINE_CELL_METRES / 2;
export const SCRAPLINE_HALF_GRID_MAX_CELLS = SCRAPLINE_MAX_PARTS * 8;

type Cell = Readonly<ScraplinePoint>;
type PreviewBase = Readonly<Pick<ScraplinePart, 'rotation' | 'paint'> & {
  anchor: Cell;
  sourceCell: Cell;
  mass: number;
}>;
export type ScraplineHalfGridPart = PreviewBase & (
  | Readonly<{mode: 'subdivided-cube'; kind: 'cube'; extent: 1}>
  | Readonly<{mode: 'retained'; kind: Exclude<ScraplinePart['kind'], 'cube'>; extent: 2}>
);
export type ScraplineHalfGridPreview = Readonly<{
  version: 2;
  sourceVersion: 1;
  cellMetres: number;
  source: ScraplineBlueprint;
  parts: readonly ScraplineHalfGridPart[];
  occupiedCells: number;
  mass: number;
  bounds: Readonly<{min: Cell; max: Cell}>;
}>;

const axes = ['x', 'y', 'z'] as const;
const offsets = [0, 1] as const;

/** Fine-grid indices start at the legacy lower face. The core stays centered at world zero. */
export function scraplineHalfGridCenter(anchor: Cell, extent: 1 | 2 = 1): Cell {
  const offset = extent / 2 - 1;
  return {
    x: (anchor.x + offset) * SCRAPLINE_HALF_GRID_METRES,
    y: (anchor.y + offset) * SCRAPLINE_HALF_GRID_METRES,
    z: (anchor.z + offset) * SCRAPLINE_HALF_GRID_METRES,
  };
}

function buildPreview(blueprint: ScraplineBlueprint): ScraplineHalfGridPreview {
  const stats = inspectScraplineBlueprint(blueprint);
  const source = Object.freeze(blueprint.map(part => Object.freeze(part)));
  const parts: ScraplineHalfGridPart[] = [];
  for (const {x, y, z, kind, rotation, paint} of source) {
    const sourceCell = Object.freeze({x, y, z});
    const origin = {x: 2 * x, y: 2 * y, z: 2 * z};
    const mass = scraplineParts[kind].mass;
    if (kind === 'cube') {
      // Only a plain full cube can be split without inventing subcell shape,
      // functional attachment behavior, or a new collision model.
      for (const dx of offsets) for (const dy of offsets) for (const dz of offsets) {
        const anchor = Object.freeze({x: origin.x + dx, y: origin.y + dy, z: origin.z + dz});
        parts.push(Object.freeze({mode: 'subdivided-cube', kind, anchor, sourceCell, extent: 1, rotation, paint, mass: mass / 8}));
      }
    } else {
      parts.push(Object.freeze({mode: 'retained', kind, anchor: Object.freeze(origin), sourceCell, extent: 2, rotation, paint, mass}));
    }
  }
  const min = {x: 0, y: 0, z: 0}, max = {x: 0, y: 0, z: 0};
  for (const axis of axes) {
    min[axis] = (stats.bounds.min[axis] - .5) * SCRAPLINE_CELL_METRES;
    max[axis] = (stats.bounds.max[axis] + .5) * SCRAPLINE_CELL_METRES;
  }
  return Object.freeze({
    version: 2, sourceVersion: 1, cellMetres: SCRAPLINE_HALF_GRID_METRES,
    source, parts: Object.freeze(parts), occupiedCells: source.length * 8, mass: stats.mass,
    bounds: Object.freeze({min: Object.freeze(min), max: Object.freeze(max)}),
  });
}

/** Read-only projection, not a save format or a physics blueprint. */
export function planScraplineHalfGridPreview(build: unknown): ScraplineHalfGridPreview | null {
  const normalized = normalizeScraplineBlueprint(build);
  return normalized ? buildPreview(normalized) : null;
}

/** Only the existing v1 archive parser can admit saved data. Never rewrites it. */
export function planScraplineHalfGridArchive(text: unknown): ScraplineHalfGridPreview | null {
  const normalized = parseScraplineBlueprint(text);
  return normalized ? buildPreview(normalized) : null;
}
