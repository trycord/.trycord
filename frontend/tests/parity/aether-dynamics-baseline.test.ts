import {createHash} from 'node:crypto';
import {arch, cpus, platform, release} from 'node:os';
import {performance} from 'node:perf_hooks';
import {describe, expect, it} from 'vitest';
import type {ScraplineBlueprint, ScraplinePart} from '../../src/features/activities/scraplineAssembly';
import {
  createScraplineSimulation, damageScraplinePart, repairScraplineSimulation, scraplineDriveStats,
  stepScraplineSimulation, type ScraplineInput,
} from '../../src/features/activities/scraplineSimulation';

type Cell = Pick<ScraplinePart, 'x' | 'y' | 'z'>;
type Action =
  | {kind: 'step'; ticks: number; input: ScraplineInput}
  | {kind: 'damage'; cell: Cell; amount: number}
  | {kind: 'repair'};
type Course = {name: string; blueprint: ScraplineBlueprint; commands: readonly Action[]; rough?: boolean};

const part = (kind: ScraplinePart['kind'], x = 0, y = 0, z = 0): ScraplinePart => ({kind, x, y, z, rotation: 0, paint: 0});
const drive = (ticks: number, throttle: number, steer = 0, brake = false, pitch = 0): Action =>
  ({kind: 'step', ticks, input: {throttle, steer, brake, pitch}});
const cut = (x: number, y: number, z: number): Action => ({kind: 'damage', cell: {x, y, z}, amount: 1000});
const repair: Action = {kind: 'repair'};
const wheels = [part('core'), part('battery', 0, 1), part('beam', 0, 0, 1),
  part('wheel', -1, 0, 0), part('wheel', 1, 0, 0), part('wheel', -1, 0, 1), part('wheel', 1, 0, 1)];
const tracks = [part('core'), part('battery', 0, 1), part('track', -1), part('track', 1)];
const flyer = [part('core'), part('battery', 0, 1), part('wing', -1), part('wing', 1), part('thruster', 0, 0, -1)];
const stress = [part('core')];
for (let x = -6; x <= 6; x++) {
  for (let z = -6; z <= 6; z++) {
    if (x || z) stress.push(part((x + z) % 2 === 0 ? 'hover' : 'beam', x, 0, z));
    if ((x - z) % 2 === 0) stress.push(part('battery', x, 1, z));
  }
}

const courses: readonly Course[] = [
  {name: '4-wheel rough traverse', blueprint: wheels, rough: true,
    commands: [drive(180, 1, .2), drive(60, 0, 0, true), drive(120, .6, -.25)]},
  {name: 'track pivot, loss and repair', blueprint: tracks,
    commands: [drive(36, 0, 1), drive(140, .9, .2), cut(1, 0, 0), drive(120, .9), repair, drive(36, 0, 1)]},
  {name: 'intact takeoff and bank', blueprint: flyer,
    commands: [drive(110, 1), drive(35, 1), drive(115, .85, .3, false, .12)]},
  {name: 'airborne wing loss and restoration', blueprint: flyer,
    commands: [drive(110, 1), cut(-1, 0, 0), drive(35, 1), cut(1, 0, 0), drive(150, 1), repair, drive(145, 1)]},
  {name: 'structural blast and disconnected section', blueprint: [...wheels, part('beam', 0, 0, 2),
    part('armor', 0, 0, 3), part('battery', 0, 1, 3)], rough: true,
    commands: [drive(100, 1, .15), cut(0, 0, 2), drive(100, 1), repair, drive(100, 1, .15)]},
  {name: 'dense hover rough-step stress', blueprint: stress, rough: true,
    commands: [drive(200, 1, .15), drive(200, .7, -.1), drive(200, .6, .35)]},
];

type TimeKind = 'init' | 'step' | 'damage' | 'repair';
type Times = Record<TimeKind, number>;
const surface = (x: number, z: number) => Math.sin(x * .15 + z * .2) * .12;
function replay(course: Course, mode: 'batch' | 'individual', times?: Times) {
  const clock = times ? performance.now.bind(performance) : () => 0;
  let start = clock();
  const sim = createScraplineSimulation(course.blueprint, {arenaHalfExtent: 120, ...(course.rough ? {groundHeight: surface} : {})});
  if (times) times.init = clock() - start;
  const samples = [];
  for (const command of course.commands) {
    start = clock();
    let hit = null;
    switch (command.kind) {
      case 'step':
        if (mode === 'batch') stepScraplineSimulation(sim, command.input, command.ticks);
        else for (let i = 0; i < command.ticks; i++) stepScraplineSimulation(sim, command.input);
        break;
      case 'damage': hit = damageScraplinePart(sim, command.cell, command.amount); break;
      case 'repair': repairScraplineSimulation(sim); break;
    }
    if (times) times[command.kind] += clock() - start;
    samples.push({
      phase: command.kind, body: {...sim.body}, stats: scraplineDriveStats(sim), tick: sim.tick,
      blueprint: sim.blueprint, energy: sim.energy, health: sim.health, hit,
    });
  }
  return samples;
}
const digest = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const predict = (name: string) => replay(courses.find(course => course.name.startsWith(name))!, 'batch');

describe('Aether Dynamics Scrapline baseline', () => {
  for (const course of courses) {
    it(`repeats exact input and matches single-tick execution: ${course.name}`, () => {
      const expected = replay(course, 'batch');
      const actual = replay(course, 'individual');
      expect(actual).toEqual(expected);
      expect(digest(replay(course, 'batch'))).toBe(digest(expected));
      expect(actual.every(sample => Object.values(sample.body).every(Number.isFinite))).toBe(true);
    });
  }
  it('exercises movement, disabled propulsion, detachment and exact restoration rather than empty ticks', () => {
    const wheeled = predict('4-wheel');
    const tracked = predict('track');
    const intact = predict('intact');
    const airDamage = predict('airborne');
    const structure = predict('structural');
    const dense = predict('dense');
    expect(wheeled[0]!.stats.driveWheels).toBe(4);
    expect(wheeled[0]!.body.speed).toBeGreaterThan(0);
    expect(wheeled[1]!.body.speed).toBeLessThan(wheeled[0]!.body.speed);
    expect(tracked[0]!.body.yaw).toBeGreaterThan(.5);
    expect(tracked[2]!.stats).toMatchObject({driveTracks: 1, canPivot: false});
    expect(tracked[4]!.blueprint).toEqual(tracked[0]!.blueprint);
    expect(airDamage[2]!.stats.altitude).toBeLessThan(intact[1]!.stats.altitude);
    expect(Math.abs(airDamage[2]!.body.roll)).toBeGreaterThan(.15);
    expect(airDamage[4]!.stats.altitude).toBe(0);
    expect(airDamage[6]!.body).toEqual(intact[1]!.body);
    expect(structure[1]!.blueprint).toHaveLength(structure[0]!.blueprint.length - 3);
    expect(structure[3]!.blueprint).toEqual(structure[0]!.blueprint);
    expect(dense[2]!.blueprint).toHaveLength(254);
    expect(dense[2]!.tick).toBe(600);
  });

  it.runIf(process.env.AETHER_DYNAMICS_BENCH === '1')('samples replay CPU-side elapsed time by operation', () => {
    const warmups = 16, runs = 48;
    const nearestRank = (values: number[], quantile: number) => {
      const sorted = [...values].sort((a, b) => a - b);
      return Number(sorted[Math.ceil(sorted.length * quantile) - 1]!.toFixed(4));
    };
    const limits = {init: 1, step: 0, damage: 0, repair: 0};
    const results = [];
    for (const course of courses) {
      const reference = digest(replay(course, 'individual'));
      const samples: Record<TimeKind, number[]> = {init: [], step: [], damage: [], repair: []};
      const commands = {...limits};
      let ticks = 0;
      for (const action of course.commands) {
        commands[action.kind]++;
        if (action.kind === 'step') ticks += action.ticks;
      }
      for (let i = 0; i < warmups + runs; i++) {
        const times: Times = {init: 0, step: 0, damage: 0, repair: 0};
        const measured = replay(course, 'batch', times);
        expect(digest(measured)).toBe(reference);
        if (i >= warmups) for (const kind of Object.keys(samples) as TimeKind[]) samples[kind].push(times[kind]);
      }
      const elapsedMs = (Object.keys(samples) as TimeKind[]).flatMap(kind => commands[kind]
        ? [{operation: kind, callsPerReplay: commands[kind], p50: nearestRank(samples[kind], .5), p95: nearestRank(samples[kind], .95)}]
        : []);
      results.push({name: course.name, parts: course.blueprint.length, ticks, digest: reference, elapsedMs});
    }
    console.info('AETHER_DYNAMICS_CPU_BASELINE', JSON.stringify({
      node: process.version, os: platform(), kernel: release(), arch: arch(), cpu: cpus()[0]?.model, warmups, runs, results,
    }));
  });
});
