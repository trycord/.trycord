import {expect, it} from 'vitest';
import {inspectScraplineBlueprint, serializeScraplineBlueprint} from '../../src/features/activities/scraplineAssembly';
import {planScraplineHalfGridPreview} from '../../src/features/activities/scraplineGridPreview';
import {importScraplineFineWorkspace, serializeScraplineFineWorkspace, parseScraplineFineWorkspace} from '../../src/features/activities/scraplineFineWorkspace';
import {
  createScraplineSimulation, scraplineDriveStats, stepScraplineSimulation,
} from '../../src/features/activities/scraplineSimulation';
import {scraplineFunctionalBenchFixtures} from '../fixtures/scrapline-benchmark-builds';

it('keeps the ground, hover and fixed-wing fixtures connected, powered and moving on the v1 runtime', () => {
  for (const [id, source] of Object.entries(scraplineFunctionalBenchFixtures())) {
    const stats = inspectScraplineBlueprint(source);
    expect(stats.connected, id).toBe(true);
    expect(stats.powerSupply, id).toBeGreaterThanOrEqual(stats.powerDraw);
    expect(id === 'fixedWing' ? stats.flightReady : stats.ready, id).toBe(true);
    const plan = planScraplineHalfGridPreview(source);
    expect(plan?.occupiedCells, id).toBe(source.length * 8);
    expect(plan?.mass, id).toBeCloseTo(stats.mass);
    const sim = createScraplineSimulation(source, {arenaHalfExtent: 120});
    stepScraplineSimulation(sim, {throttle: 1, steer: 0}, 140);
    expect(sim.body.z, id).toBeGreaterThan(id === 'hover' ? 3 : 7);
    if (id === 'fixedWing') expect(scraplineDriveStats(sim).altitude).toBeGreaterThan(0.45);
    if (id === 'hover') {
      expect(stats.hover, id).toBe(2);
      expect(stats.wheels, id).toBe(0);
    }
  }
});

it('imports and round-trips the three functional v1 sources in native edit storage, without implying native driving', () => {
  for (const [id, source] of Object.entries(scraplineFunctionalBenchFixtures())) {
    const archive = serializeScraplineBlueprint(source);
    expect(archive, id).not.toBeNull();
    const workspace = importScraplineFineWorkspace(archive);
    expect(workspace?.originalV1, id).toBe(archive);
    expect(workspace?.grid.cellCount, id).toBe(source.length * 8);
    expect(workspace?.grid.connectedTo('core'), id).toBe(source.length);
    if (!workspace) throw new Error('Expected imported ' + id);
    const reloaded = parseScraplineFineWorkspace(serializeScraplineFineWorkspace(workspace));
    expect(reloaded?.parts, id).toEqual(workspace.parts);
    expect(reloaded?.originalV1, id).toBe(archive);
  }
});
