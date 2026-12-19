import {describe, expect, it} from 'vitest';
import {buildAetherGrid, editAetherGrid, type AetherGridPart, type AetherGridBasis} from '../../src/features/activities/aetherGridOccupancy';

const p = (x = 0, y = 0, z = 0) => ({x, y, z});
const identity: AetherGridBasis = [p(1), p(0, 1), p(0, 0, 1)];
const yaw: AetherGridBasis = [p(0, 0, -1), p(0, 1), p(1)];
const limits = {min: p(-4, -4, -4), max: p(4, 4, 4), maxParts: 16, maxCells: 16};
const unit = (id: string, anchor = p()): AetherGridPart => ({id, anchor, basis: identity, cells: [p()]});

describe('Aether integer occupancy', () => {
  it('rotates a signed asymmetric footprint around its local origin then anchors the lower bound', () => {
    const grid = buildAetherGrid([{...unit('elbow', p(-2, 1, -3)), basis: yaw, cells: [p(), p(1), p(0, 0, 1)]}], limits)!;
    expect(grid.cellsFor('elbow')).toEqual([p(-2, 1, -2), p(-2, 1, -3), p(-1, 1, -2)]);
    expect(grid.ownerAt(p(-1, 1, -3))).toBeUndefined();
    expect(grid.ownerAt(p(-1, 1, -2))).toBe('elbow');
  });

  it('rotates explicit sockets and joins only matching opposite faces', () => {
    const component: AetherGridPart = {...unit('module'), basis: yaw, sockets: [{cell: p(), face: 'z+', channel: 'mount'}]};
    const socket = (face: 'x-' | 'x+', channel: string): AetherGridPart =>
      ({...unit('dock', p(1)), sockets: [{cell: p(), face, channel}]});
    expect(buildAetherGrid([component, socket('x-', 'mount')], limits)!.neighbors('module')).toEqual(['dock']);
    expect(buildAetherGrid([component, socket('x+', 'mount')], limits)!.neighbors('module')).toEqual([]);
    expect(buildAetherGrid([component, socket('x-', 'other')], limits)!.neighbors('module')).toEqual([]);
    expect(buildAetherGrid([component, unit('diagonal', p(1, 1))], limits)!.connectedTo('module')).toBe(1);
    expect(buildAetherGrid([{...component, cells: [p(), p(0, 0, 1)]}], limits)).toBeNull();
  });

  it('makes removal and replacement transactional and verifies final connectivity', () => {
    const core = unit('core'), bridge = unit('bridge', p(1)), tip = unit('tip', p(2));
    const grid = buildAetherGrid([core, bridge, tip], limits)!;
    expect(editAetherGrid(grid, limits, {remove: ['bridge'], connectedTo: 'core'})).toBeNull();
    expect(editAetherGrid(grid, limits, {place: [unit('bad', p(2))]})).toBeNull();
    expect(editAetherGrid(grid, limits, {remove: ['missing']})).toBeNull();
    expect(grid.ownerAt(p(1))).toBe('bridge');
    const changed = editAetherGrid(grid, limits, {remove: ['bridge'], place: [unit('new', p(1))], connectedTo: 'core'})!;
    expect(changed.neighbors('new')).toEqual(['core', 'tip']);
    expect(changed.connectedTo('core')).toBe(3);
  });

  it('rejects reflected bases, out-of-bounds cells, overlaps, ambiguous sockets and oversized writes', () => {
    const core = unit('core');
    const badBasis: AetherGridBasis = [p(-1), p(0, 1), p(0, 0, 1)];
    const socket = {cell: p(), face: 'x+' as const, channel: 'mount'};
    expect(buildAetherGrid([{...core, basis: badBasis}], limits)).toBeNull();
    expect(buildAetherGrid([{...core, cells: [p(), p(5)]}], limits)).toBeNull();
    expect(buildAetherGrid([core, unit('other')], limits)).toBeNull();
    expect(buildAetherGrid([{...core, cells: [p(), p()]}], limits)).toBeNull();
    expect(buildAetherGrid([{...core, sockets: [socket, socket]}], limits)).toBeNull();
    expect(buildAetherGrid([{...core, cells: [p(), p(1)]}], {...limits, maxCells: 1})).toBeNull();
  });
});
