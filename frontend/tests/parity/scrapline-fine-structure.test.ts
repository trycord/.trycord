import {describe, expect, it} from 'vitest';
import {inspectScraplineBlueprint, parseScraplineBlueprint, scraplineParts, type ScraplinePart} from '../../src/features/activities/scraplineAssembly';
import {estimateScraplineFinePart, estimateScraplineFineStructure} from '../../src/features/activities/scraplineFineStructure';
import {editScraplineFineWorkspace, importScraplineFineWorkspace, newScraplineFineWorkspace, type ScraplineFinePart} from '../../src/features/activities/scraplineFineWorkspace';

const point = (x = 0, y = 0, z = 0) => ({x, y, z});
const fine = (kind: 'cube' | 'wedge' | 'corner', index: number, x = index + 2, y = 0, z = 0): ScraplineFinePart =>
  ({id: `part-${index}`, kind, layout: 'fine', rotation: index % 24, paint: index % 8, anchor: point(x, y, z)});
const legacy = (kind: ScraplinePart['kind'], x = 0, y = 0, z = 0): ScraplinePart =>
  ({kind, x, y, z, rotation: Math.abs(x) % 24, paint: Math.abs(x) % 8});
const resources = ({mass, cost, capacity, durability, powerDraw, powerSupply}: ReturnType<typeof estimateScraplineFineStructure>) =>
  ({mass, cost, capacity, durability, powerDraw, powerSupply});

describe('Scrapline fine structural estimates', () => {
  it('does not penalize equal-volume subdivision of a legacy cube', () => {
    const core = newScraplineFineWorkspace();
    const retained = editScraplineFineWorkspace(core, {place: [{...fine('cube', 0), kind: 'cube', layout: 'retained'}]})!;
    const parts = [];
    for (let x = 0; x < 2; x++) for (let y = 0; y < 2; y++) for (let z = 0; z < 2; z++) {
      parts.push(fine('cube', parts.length, 2 + x, y, z));
    }
    const tiled = editScraplineFineWorkspace(core, {place: parts})!;
    const original = estimateScraplineFineStructure(retained), subdivided = estimateScraplineFineStructure(tiled);
    expect(resources(subdivided)).toEqual(resources(original));
    expect(subdivided.bounds.min).toEqual(point(-.325, -.325, -.325));
    expect(subdivided.bounds.max.x).toBeCloseTo(.975, 12);
    expect(subdivided.bounds).toEqual(original.bounds);
    expect(subdivided.dimensions).toEqual(original.dimensions);
    expect(subdivided.occupiedCells).toBe(original.occupiedCells);
    expect(estimateScraplineFinePart(parts[0]!)).toMatchObject({mass: .25, cost: .5, capacity: .5, durability: 6});
  });

  it('uses explicit proportional slope and corner budgets with no per-piece rounding', () => {
    const core = newScraplineFineWorkspace();
    const estimate = (kind: 'cube' | 'wedge' | 'corner', count: number) => estimateScraplineFineStructure(
      editScraplineFineWorkspace(core, {place: Array.from({length: count}, (_, i) => fine(kind, i))})!,
    );
    const cubes = estimate('cube', 3), slopes = estimate('wedge', 4), corners = estimate('corner', 6);
    expect(resources(slopes)).toEqual(resources(cubes));
    expect(resources(corners)).toEqual(resources(cubes));
    expect(slopes.nativeMaterialVolumeM3).toBe(cubes.nativeMaterialVolumeM3);
    expect(corners.nativeMaterialVolumeM3).toBe(cubes.nativeMaterialVolumeM3);
    expect(cubes.provisionalParts).toBe(0);
    expect(slopes.provisionalParts).toBe(4);
    expect(corners.provisionalParts).toBe(6);
    expect(slopes.occupiedCells).toBe(cubes.occupiedCells + 1);
    expect(estimateScraplineFinePart(fine('wedge', 0))).toMatchObject({
      mass: .1875, cost: .375, capacity: .375, durability: 4.5, basis: 'provisional-material-volume',
    });
  });

  it('matches a valid mixed v1 archive and preserves each retained equipment stat independently', () => {
    const text = JSON.stringify({version: 1, parts: [
      legacy('core'), legacy('cube', -1), legacy('cube', -2), legacy('wedge', -3),
      legacy('wheel', 1), legacy('track', 2), legacy('wing', 3), legacy('thruster', 4),
      legacy('battery', 0, 1), legacy('armor', 0, 0, 1), legacy('pulse', 0, 0, -1),
    ]}, null, 2);
    const parsed = parseScraplineBlueprint(text)!;
    const original = inspectScraplineBlueprint(parsed);
    const workspace = importScraplineFineWorkspace(text)!;
    const next = estimateScraplineFineStructure(workspace);
    expect(next.mass).toBeCloseTo(original.mass, 12);
    expect(next).toMatchObject({cost: original.cost, capacity: original.capacity, powerDraw: original.powerDraw,
      powerSupply: original.powerSupply, durability: parsed.reduce((sum, p) => sum + scraplineParts[p.kind].health, 0),
      occupiedCells: parsed.length * 8, provisionalParts: 0});
    for (const axis of ['x', 'y', 'z'] as const) {
      expect(next.dimensions[axis]).toBeCloseTo(original.dimensions[axis] * .65, 12);
      expect(next.bounds.min[axis]).toBeCloseTo((original.bounds.min[axis] - .5) * .65, 12);
      expect(next.bounds.max[axis]).toBeCloseTo((original.bounds.max[axis] + .5) * .65, 12);
    }
    const retained = workspace.parts.filter(p => p.layout === 'retained');
    expect(retained.map(p => estimateScraplineFinePart(p))).toEqual(retained.map(({kind}) => {
      const rule = scraplineParts[kind];
      return {mass: rule.mass, cost: rule.cost, capacity: rule.capacity, durability: rule.health, powerDraw: rule.draw,
        powerSupply: rule.supply, basis: 'catalogue', nativeMaterialVolumeM3: null};
    }));
    expect(workspace.originalV1).toBe(text);
  });
});
