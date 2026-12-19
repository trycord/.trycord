import {scraplineParts, type ScraplineKind} from './scraplineAssembly';
import {SCRAPLINE_HALF_GRID_METRES} from './scraplineGridPreview';
import type {ScraplineFinePart, ScraplineFineWorkspace} from './scraplineFineWorkspace';

const axes = ['x', 'y', 'z'] as const;
// Exact common budget unit: catalog values use hundredths, and native
// structure uses 4/32, 3/32 or 2/32 of the old homogeneous cube.
const catalogueResolution = 100;
const solidCubeUnits = 32;
const unitsPerPoint = catalogueResolution * solidCubeUnits;
const nativeUnits = {cube: 4, wedge: 3, corner: 2} as const;
const nativeFineVolume = SCRAPLINE_HALF_GRID_METRES ** 3;
const fields = ['mass', 'cost', 'capacity', 'durability', 'powerDraw', 'powerSupply'] as const;
type Field = typeof fields[number];
type Resources = Readonly<Record<Field, number>>;
type Point = Readonly<{x: number; y: number; z: number}>;

export type ScraplineFinePartEstimate = Resources & Readonly<{
  basis: 'catalogue' | 'provisional-material-volume';
  /** Retained shaped/equipment volume is not guessed from its occupancy. */
  nativeMaterialVolumeM3: number | null;
}>;
export type ScraplineFineStructureEstimate = Resources & Readonly<{
  occupiedCells: number;
  bounds: Readonly<{min: Point; max: Point}>;
  dimensions: Point;
  nativeMaterialVolumeM3: number;
  provisionalParts: number;
}>;

function catalogueUnits(value: number) {
  const quantized = Math.round(value * catalogueResolution);
  if (quantized / catalogueResolution !== value) {
    throw new RangeError('Extend the structural estimate precision for this catalog value');
  }
  return quantized;
}
function buildCatalog(kind: ScraplineKind): Resources {
  const rule = scraplineParts[kind];
  return Object.freeze({
    mass: catalogueUnits(rule.mass), cost: catalogueUnits(rule.cost), capacity: catalogueUnits(rule.capacity),
    durability: catalogueUnits(rule.health), powerDraw: catalogueUnits(rule.draw), powerSupply: catalogueUnits(rule.supply),
  });
}
const catalog = new Map((Object.keys(scraplineParts) as ScraplineKind[]).map(kind => [kind, buildCatalog(kind)]));

function estimateUnits(part: ScraplineFinePart, units: Record<Field, number>) {
  const fine = part.layout === 'fine';
  const base = catalog.get(fine ? 'cube' : part.kind)!;
  const volume = fine ? nativeUnits[part.kind] : solidCubeUnits;
  for (const field of fields) units[field] += volume * base[field];
  return fine ? volume : 0;
}
const zero = (): Record<Field, number> => ({mass: 0, cost: 0, capacity: 0, durability: 0, powerDraw: 0, powerSupply: 0});
function asPoints(units: Record<Field, number>): Resources {
  for (const field of fields) units[field] /= unitsPerPoint;
  return units;
}

export function estimateScraplineFinePart(part: ScraplineFinePart): ScraplineFinePartEstimate {
  const units = zero();
  const nativeVolumeUnits = estimateUnits(part, units);
  return Object.freeze({
    ...asPoints(units), basis: part.layout === 'fine' && part.kind !== 'cube' ? 'provisional-material-volume' : 'catalogue',
    nativeMaterialVolumeM3: part.layout === 'fine' ? nativeVolumeUnits / nativeUnits.cube * nativeFineVolume : null,
  });
}

/** Read-only inventory estimates. This does not allocate hit points or colliders. */
export function estimateScraplineFineStructure(workspace: ScraplineFineWorkspace): ScraplineFineStructureEstimate {
  const units = zero();
  const min = {x: Infinity, y: Infinity, z: Infinity}, max = {x: -Infinity, y: -Infinity, z: -Infinity};
  let nativeVolumeUnits = 0, provisionalParts = 0;
  for (const part of workspace.parts) {
    nativeVolumeUnits += estimateUnits(part, units);
    if (part.layout === 'fine' && part.kind !== 'cube') provisionalParts++;
    for (const cell of workspace.grid.cellsFor(part.id)!) for (const axis of axes) {
      min[axis] = Math.min(min[axis], cell[axis]);
      max[axis] = Math.max(max[axis], cell[axis]);
    }
  }
  const dimensions = {x: 0, y: 0, z: 0};
  for (const axis of axes) {
    // Index zero begins one half-cell below the center of the retained core.
    dimensions[axis] = (max[axis] - min[axis] + 1) * SCRAPLINE_HALF_GRID_METRES;
    min[axis] = (min[axis] - 1) * SCRAPLINE_HALF_GRID_METRES;
    max[axis] *= SCRAPLINE_HALF_GRID_METRES;
  }
  return Object.freeze({
    ...asPoints(units), occupiedCells: workspace.grid.cellCount,
    bounds: Object.freeze({min: Object.freeze(min), max: Object.freeze(max)}),
    dimensions: Object.freeze(dimensions), nativeMaterialVolumeM3: nativeVolumeUnits / nativeUnits.cube * nativeFineVolume,
    provisionalParts,
  });
}
