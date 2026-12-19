import {describe, expect, it} from 'vitest';
import {createScraplineFineHealth} from '../../src/features/activities/scraplineFineDamage';
import {estimateScraplineFinePart} from '../../src/features/activities/scraplineFineStructure';
import {
  editScraplineFineWorkspace, newScraplineFineWorkspace, serializeScraplineFineWorkspace, type ScraplineFinePart,
} from '../../src/features/activities/scraplineFineWorkspace';

const c = (x: number, y = 0, z = 0) => ({x, y, z});
const cube = (id: string, x: number, y = 0, z = 0): ScraplineFinePart => ({
  id, layout: 'fine', kind: 'cube', anchor: c(x, y, z), rotation: 0, paint: 0,
});
const draft = (place: ScraplineFinePart[]) => editScraplineFineWorkspace(newScraplineFineWorkspace(), {place})!;

describe('Scrapline native component health and separation', () => {
  it('resolves a non-anchor occupied cell to one retained component, not to an adjacent part', () => {
    const wheel: ScraplineFinePart = {
      id: 'wheel', layout: 'retained', kind: 'wheel', anchor: c(2), rotation: 3, paint: 0,
    };
    const build = draft([wheel, cube('other', -1)]);
    const before = serializeScraplineFineWorkspace(build);
    const state = createScraplineFineHealth(build)!;
    expect(state.ownerAt(c(3, 1, 1))).toBe('wheel');
    const damaged = state.hit(c(3, 1, 1), .75)!;
    expect(damaged.hitPartId).toBe('wheel');
    expect(damaged.state.healthAt('wheel')).toBe(estimateScraplineFinePart(wheel).durability - .75);
    expect(damaged.state.healthAt('other')).toBe(state.healthAt('other'));
    expect(damaged.detached).toEqual([]);
    const broken = damaged.state.hit(c(2), 500)!;
    expect(broken.destroyedPartId).toBe('wheel');
    expect(broken.state.ownerAt(c(3, 1, 1))).toBeUndefined();
    expect(broken.state.hit(c(3, 1, 1), 1)).toBeNull();
    expect(state.ownerAt(c(3, 1, 1))).toBe('wheel');
    expect(serializeScraplineFineWorkspace(build)).toBe(before);
  });

  it('keeps damaged health in the detached island and does not spill overkill', () => {
    const state = createScraplineFineHealth(draft([
      cube('bridge', 2), cube('middle', 3), cube('tip', 4), cube('other', -1),
    ]), () => 10)!;
    const bruised = state.hit(c(4), 2)!.state;
    const broken = bruised.hit(c(2), 100)!;
    expect(broken.detached).toEqual([[{partId: 'middle', health: 10}, {partId: 'tip', health: 8}]]);
    expect(broken.state.healthAt('other')).toBe(10);
    expect(broken.state.healthAt('core')).toBe(10);
    expect(broken.state.healthAt('tip')).toBeUndefined();
    expect(broken.state.ownerAt(c(4))).toBeUndefined();
    expect(broken.state.hit(c(4), 1)).toBeNull();
  });

  it('keeps an alternate load path and deterministically separates islands after core loss', () => {
    const state = createScraplineFineHealth(draft([
      cube('z-flank', -1), cube('fuse', 2), cube('return', 2, 1), cube('span', 3), cube('brace', 3, 1),
    ]), () => 10)!;
    const cut = state.hit(c(2), 10)!;
    expect(cut.detached).toEqual([]);
    expect(cut.state.healthAt('span')).toBe(10);
    const lost = cut.state.hit(c(1, 1, 1), 10)!;
    expect(lost.destroyedPartId).toBe('core');
    expect(lost.detached).toEqual([
      [{partId: 'brace', health: 10}, {partId: 'return', health: 10}, {partId: 'span', health: 10}],
      [{partId: 'z-flank', health: 10}],
    ]);
    expect(lost.state.healthAt('core')).toBeUndefined();
    expect(lost.state.ownerAt(c(-1))).toBeUndefined();
  });

  it('rejects invalid hit strength, noninteger cells, empty space and nonpositive durability', () => {
    const source = newScraplineFineWorkspace();
    for (const hp of [0, -1, NaN, Infinity, 1_000_001]) expect(createScraplineFineHealth(source, () => hp)).toBeNull();
    const state = createScraplineFineHealth(source)!;
    for (const damage of [0, -1, NaN, Infinity, 1_000_001, Number.MIN_VALUE]) expect(state.hit(c(0), damage)).toBeNull();
    expect(state.hit(c(.5), 1)).toBeNull();
    expect(state.hit(c(12), 1)).toBeNull();
    expect(state.healthAt('__proto__')).toBeUndefined();
  });
});
