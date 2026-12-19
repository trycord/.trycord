import {arch, cpus, platform, release} from 'node:os';
import {expect, it} from 'vitest';
import {
  editScraplineFineWorkspace, newScraplineFineWorkspace, type ScraplineFinePart,
} from '../../src/features/activities/scraplineFineWorkspace';
import {
  SCRAPLINE_OCCUPANCY_FIXTURE_SIZES, scraplineOccupancyBenchAnchors,
} from '../fixtures/scrapline-benchmark-builds';

const warmup = 6;
const samples = 24;
const lookupCount = 4096;

function measure(run: () => void) {
  const values: number[] = [];
  for (let i = 0; i < warmup + samples; i++) {
    const start = performance.now();
    run();
    const duration = performance.now() - start;
    if (i >= warmup) values.push(duration);
  }
  values.sort((a, b) => a - b);
  const at = (fraction: number) => Number(values[Math.ceil(values.length * fraction) - 1]!.toFixed(3));
  return {samples, medianMs: at(0.5), p95Ms: at(0.95)};
}

it.runIf(process.env.SCRAPLINE_NATIVE_BENCH === '1')('samples native occupancy and atomic edit costs at each supported size', () => {
  const base = newScraplineFineWorkspace();
  const results = SCRAPLINE_OCCUPANCY_FIXTURE_SIZES.map(totalParts => {
    const anchors = scraplineOccupancyBenchAnchors(totalParts);
    const parts: ScraplineFinePart[] = anchors.map((anchor, i) => ({
      id: 'block-' + i, anchor, kind: 'cube', layout: 'fine', rotation: 0, paint: i % 8,
    }));
    const workspace = editScraplineFineWorkspace(base, {place: parts});
    if (workspace === null) return {totalParts, status: 'not admitted'};

    expect(workspace.parts).toHaveLength(totalParts);
    expect(workspace.grid.cellCount).toBe(totalParts + 7);
    expect(workspace.grid.connectedTo('core')).toBe(totalParts);
    expect(base.parts).toHaveLength(1);
    expect(workspace.grid.ownerAt({x: 1, y: 1, z: 1})).toBe('core');
    for (const part of parts) {
      expect(workspace.grid.ownerAt(part.anchor)).toBe(part.id);
    }

    const last = parts.at(-1)!;
    const candidate: ScraplineFinePart = {...last, id: 'side-probe', anchor: {x: 0, y: 2, z: -1}};
    const placed = editScraplineFineWorkspace(workspace, {place: [candidate]});
    const removed = editScraplineFineWorkspace(workspace, {remove: [last.id]});
    expect(removed?.parts).toHaveLength(totalParts - 1);
    if (placed) {
      expect(placed.parts).toHaveLength(totalParts + 1);
      expect(placed.grid.ownerAt(candidate.anchor)).toBe(candidate.id);
    }
    expect(editScraplineFineWorkspace(workspace, {place: [{...last, id: 'overlap-probe'}]})).toBeNull();

    const queries = Array.from({length: lookupCount}, (_, i) =>
      i % 2 ? anchors[(i * 43) % anchors.length]! : {x: -1, y: 2, z: i % 16});
    let checksum = 0;
    const occupancy = measure(() => {
      let hits = 0;
      for (const cell of queries) if (workspace.grid.ownerAt(cell) != null) hits++;
      checksum += hits;
    });
    expect(checksum).toBe(lookupCount / 2 * (warmup + samples));

    return {
      totalParts, fineCells: workspace.grid.cellCount, status: 'admitted', queries: lookupCount,
      occupancy, bulkPlacement: measure(() => { editScraplineFineWorkspace(base, {place: parts}); }),
      onePlacement: placed ? measure(() => { editScraplineFineWorkspace(workspace, {place: [candidate]}); }) : null,
      oneRemoval: measure(() => { editScraplineFineWorkspace(workspace, {remove: [last.id]}); }),
    };
  });

  expect(results[0]?.status, 'the 250-part connected base fixture').toBe('admitted');
  console.info('SCRAPLINE NATIVE GRID CPU BENCHMARK', JSON.stringify({
    node: process.version, os: `${platform()} ${release()} ${arch()}`, cpu: cpus()[0]?.model, warmup, results,
  }));
}, 90_000);
