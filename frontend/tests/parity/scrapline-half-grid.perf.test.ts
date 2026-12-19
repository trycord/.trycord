import {arch, cpus, platform, release} from 'node:os';
import {expect, it} from 'vitest';
import {type ScraplineBlueprint, type ScraplinePart} from '../../src/features/activities/scraplineAssembly';
import {
  planScraplineHalfGridPreview, SCRAPLINE_HALF_GRID_MAX_CELLS,
} from '../../src/features/activities/scraplineGridPreview';
import {
  createScraplineSimulation, stepScraplineSimulation,
} from '../../src/features/activities/scraplineSimulation';

const warmup = 24;
const measured = 96;
const ticks = 600;
const input = {throttle: 0.75, steer: 0.15};
const groundHeight = (x: number, z: number) => 0.12 * Math.sin(x * 0.15 + z * 0.2);

function build(width: number): ScraplineBlueprint {
  const parts: ScraplinePart[] = [];
  for (let x = 0; x < width; x++) {
    for (let z = 0; z < width; z++) {
      const kind = z !== 0 ? 'cube' : x === 0 ? 'core' : x === 1 || x === width - 1 ? 'wheel' : 'cube';
      parts.push({x, y: 0, z, kind, rotation: 0, paint: (x + z) % 8});
    }
  }
  return parts;
}

function sample<T>(setup: () => T, work: (fixture: T) => void) {
  const samples: number[] = [];
  for (let i = 0; i < warmup + measured; i++) {
    const fixture = setup();
    const start = performance.now();
    work(fixture);
    const duration = performance.now() - start;
    if (i >= warmup) samples.push(duration);
  }
  const sorted = samples.sort((a, b) => a - b);
  const percentile = (fraction: number) => Number(sorted[Math.ceil(sorted.length * fraction) - 1]!.toFixed(3));
  return {samples: sorted.length, medianMs: percentile(0.5), p95Ms: percentile(0.95)};
}

it.runIf(process.env.SCRAPLINE_FINE_GRID_BENCH === '1')('samples projection and separately reports legacy physics CPU', () => {
  const sizes = [8, 16, 32];
  const rows = sizes.map(width => {
    const blueprint = build(width);
    const plan = planScraplineHalfGridPreview(blueprint);
    if (!plan) throw new Error('Benchmark fixture did not produce a projection');
    // Validate the actual generated footprints outside the timed section, not
    // just the planner's occupiedCells aggregate.
    const cells = new Set<string>();
    for (const {anchor, extent} of plan.parts) {
      for (let x = 0; x < extent; x++) for (let y = 0; y < extent; y++) for (let z = 0; z < extent; z++) {
        cells.add(`${anchor.x + x}:${anchor.y + y}:${anchor.z + z}`);
      }
    }
    expect(plan.occupiedCells).toBe(blueprint.length * 8);
    expect(cells.size).toBe(plan.occupiedCells);
    expect(plan.parts).toHaveLength((blueprint.length - 3) * 8 + 3);
    const setup = () => createScraplineSimulation(blueprint, {groundHeight, arenaHalfExtent: 120});
    const check = setup();
    stepScraplineSimulation(check, input, ticks);
    expect(check.tick).toBe(ticks);
    expect(Number.isFinite(check.body.speed)).toBe(true);
    expect(check.body.speed).toBeGreaterThan(0);

    return {
      width, legacyParts: blueprint.length, projectedParts: plan.parts.length, occupiedFineCells: cells.size,
      projection: sample(() => blueprint, planScraplineHalfGridPreview),
      legacyPhysics: {
        ...sample(setup, sim => { stepScraplineSimulation(sim, input, ticks); }),
        ticksPerSample: ticks,
      },
    };
  });
  expect(rows.at(-1)?.occupiedFineCells).toBe(SCRAPLINE_HALF_GRID_MAX_CELLS);
  console.info('SCRAPLINE CPU BENCHMARK', JSON.stringify({
    node: process.version, os: `${platform()} ${release()} ${arch()}`, cpu: cpus()[0]?.model, warmup,
    rows,
  }));
}, 30_000);
