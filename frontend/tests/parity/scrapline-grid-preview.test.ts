import {describe, expect, it} from 'vitest';
import {
  inspectScraplineBlueprint, parseScraplineBlueprint, SCRAPLINE_MAX_PARTS, scraplineCellKey, scraplineParts,
  serializeScraplineBlueprint, type ScraplinePart,
} from '../../src/features/activities/scraplineAssembly';
import {
  planScraplineHalfGridArchive, planScraplineHalfGridPreview, SCRAPLINE_HALF_GRID_MAX_CELLS,
  scraplineHalfGridCenter, type ScraplineHalfGridPreview,
} from '../../src/features/activities/scraplineGridPreview';
import {SCRAPLINE_CELL_METRES} from '../../src/features/activities/scraplineSimulation';

const part = (kind: ScraplinePart['kind'], x = 0, y = 0, z = 0, rotation = 0, paint = 0): ScraplinePart =>
  ({kind, x, y, z, rotation, paint});
const coords = ['x', 'y', 'z'] as const;

function occupancy(plan: ScraplineHalfGridPreview) {
  const keys = new Map<string, number>();
  for (const {anchor, extent} of plan.parts) {
    for (let x = 0; x < extent; x++) for (let y = 0; y < extent; y++) for (let z = 0; z < extent; z++) {
      const key = scraplineCellKey(anchor.x + x, anchor.y + y, anchor.z + z);
      keys.set(key, (keys.get(key) ?? 0) + 1);
    }
  }
  return keys;
}

describe('Scrapline versioned half-grid preview', () => {
  it('subdivides only full cubes; every current shaped and functional kind retains its own full footprint', () => {
    const kinds = Object.keys(scraplineParts) as ScraplinePart['kind'][];
    const blueprint = kinds.map((kind, i) => part(kind, i, 0, 0, i ? 23 - i : 0, i % 8));
    const plan = planScraplineHalfGridPreview(blueprint)!;
    expect(plan).toMatchObject({version: 2, sourceVersion: 1, cellMetres: .325, source: blueprint, occupiedCells: 8 * kinds.length});
    for (const source of blueprint) {
      const members = plan.parts.filter(({sourceCell}) => sourceCell.x === source.x);
      expect(members).toHaveLength(source.kind === 'cube' ? 8 : 1);
      expect(members.every(member => member.kind === source.kind && member.rotation === source.rotation
        && member.paint === source.paint && member.extent === (source.kind === 'cube' ? 1 : 2))).toBe(true);
      expect(members.reduce((mass, member) => mass + member.mass, 0)).toBeCloseTo(scraplineParts[source.kind].mass, 10);
    }
    const cells = occupancy(plan);
    expect(cells.size).toBe(plan.occupiedCells);
    expect([...cells.values()].every(count => count === 1)).toBe(true);
  });

  it('retains the world-space outer faces, center of mass, legacy core and asymmetric negative coordinates', () => {
    const blueprint = [part('core'), part('cube', -1, 0, 0, 8, 7), part('armor', -1, -1), part('wing', 1, 0, 0, 12, 4)];
    const original = inspectScraplineBlueprint(blueprint);
    const plan = planScraplineHalfGridPreview(blueprint)!;
    expect(plan.mass).toBe(original.mass);
    expect(scraplineHalfGridCenter({x: 0, y: 0, z: 0}, 2)).toEqual({x: 0, y: 0, z: 0});
    expect(scraplineHalfGridCenter({x: -2, y: 0, z: 0}).x).toBe(-.8125);
    expect(scraplineHalfGridCenter({x: -1, y: 0, z: 0}).x).toBeCloseTo(-.4875, 12);
    for (const axis of coords) {
      const lower = [], upper = [];
      let weighted = 0;
      for (const member of plan.parts) {
        const c = scraplineHalfGridCenter(member.anchor, member.extent)[axis];
        const radius = member.extent * plan.cellMetres / 2;
        lower.push(c - radius); upper.push(c + radius); weighted += c * member.mass;
      }
      expect(Math.min(...lower)).toBeCloseTo(plan.bounds.min[axis], 12);
      expect(Math.max(...upper)).toBeCloseTo(plan.bounds.max[axis], 12);
      expect(plan.bounds.max[axis] - plan.bounds.min[axis]).toBeCloseTo(original.dimensions[axis] * SCRAPLINE_CELL_METRES, 12);
      expect(weighted / plan.mass).toBeCloseTo(original.centerOfMass[axis] * SCRAPLINE_CELL_METRES, 12);
    }
  });

  it('reads legacy archives without rewriting input or inventing a v2 save reader', () => {
    const source = [part('core'), part('cube', 1, 0, 0, 23, 7), part('track', -1, 0, 0, 2, 6)];
    const raw = JSON.stringify({version: 1, parts: source}, null, 2);
    const snapshot = structuredClone(source);
    const plan = planScraplineHalfGridArchive(raw)!;
    expect(plan.source).toEqual(parseScraplineBlueprint(raw));
    expect(planScraplineHalfGridPreview(source)).toEqual(plan);
    planScraplineHalfGridPreview(source);
    expect(source).toEqual(snapshot);
    expect(Object.isFrozen(source[0])).toBe(false);
    expect(Object.isFrozen(plan.source[0])).toBe(true);
    expect(Object.isFrozen(plan.parts[0]!.anchor)).toBe(true);
    expect(raw).toBe(JSON.stringify({version: 1, parts: snapshot}, null, 2));
    expect(planScraplineHalfGridArchive(JSON.stringify({version: 2, parts: source}))).toBeNull();
    expect(parseScraplineBlueprint(JSON.stringify(plan))).toBeNull();
  });

  it('rejects invalid topology, unknown fields, invalid orientation or paint, and oversize sources', () => {
    const core = part('core');
    for (const invalid of [
      [], [core, part('cube')], [core, part('cube', -2)], [core, part('core', 1)],
      [core, part('cube', 1, 0, 0, 24)], [core, part('cube', 1, 0, 0, 0, 8)],
      [core, {...part('cube', 1), depth: 2}], [core, {...part('cube', 1), kind: 'unknown'}],
      Array.from({length: SCRAPLINE_MAX_PARTS + 1}, () => core),
    ]) expect(planScraplineHalfGridPreview(invalid)).toBeNull();
    expect(planScraplineHalfGridArchive('{broken')).toBeNull();
    expect(planScraplineHalfGridArchive(' '.repeat(116_001))).toBeNull();
  });

  it('bounds a maximum-size 1024-part archive without overlaps or changing the old editor cap', () => {
    const source = [part('core')];
    for (let x = 0; x < 32; x++) for (let z = 0; z < 32; z++) if (x || z) source.push(part('cube', x, 0, z));
    expect(source).toHaveLength(SCRAPLINE_MAX_PARTS);
    const text = serializeScraplineBlueprint(source)!;
    const plan = planScraplineHalfGridArchive(text)!;
    expect(plan.occupiedCells).toBe(SCRAPLINE_HALF_GRID_MAX_CELLS);
    expect(plan.parts).toHaveLength((SCRAPLINE_MAX_PARTS - 1) * 8 + 1);
    const cells = occupancy(plan);
    expect(cells.size).toBe(SCRAPLINE_HALF_GRID_MAX_CELLS);
    expect([...cells.values()].every(count => count === 1)).toBe(true);
    expect(serializeScraplineBlueprint(plan.source)).toBe(text);
  });
});
