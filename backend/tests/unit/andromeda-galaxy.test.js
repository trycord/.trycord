const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { test } = require('node:test');
const { Worker } = require('node:worker_threads');
const { pathToFileURL } = require('node:url');
const path = require('node:path');
const galaxyModule = pathToFileURL(path.resolve(__dirname, '../../src/services/activities/andromeda/galaxy.mjs'));
const simulation = import(galaxyModule.href);

function graphAssertions(galaxy, limits) {
  const { systems, lanes, systemCount } = galaxy;
  const neighbours = systems.map(() => []);
  const laneKeys = [];
  assert.equal(systems.length, systemCount);
  assert.ok(lanes.length >= systemCount - 1);
  assert.ok(lanes.length <= systemCount - 1 + Math.floor(systemCount / 2));
  for (const [i, system] of systems.entries()) {
    assert.equal(system.id, i);
    assert.ok(Number.isInteger(system.x) && Math.abs(system.x) <= limits.extent);
    assert.ok(Number.isInteger(system.y) && Math.abs(system.y) <= limits.extent);
    for (let j = 0; j < i; j++) {
      const earlier = systems[j];
      assert.ok((system.x - earlier.x) ** 2 + (system.y - earlier.y) ** 2 >= limits.minimumSeparation ** 2);
    }
  }
  for (const { from, to } of lanes) {
    assert.ok(Number.isInteger(from) && Number.isInteger(to) && from >= 0 && from < to && to < systemCount);
    neighbours[from].push(to);
    neighbours[to].push(from);
    laneKeys.push(from * systemCount + to);
  }
  assert.deepEqual(laneKeys, [...new Set(laneKeys)].sort((a, b) => a - b));
  const checked = new Set([0]);
  const pending = [0];
  while (pending.length) {
    for (const id of neighbours[pending.pop()]) {
      if (!checked.has(id)) { checked.add(id); pending.push(id); }
    }
  }
  assert.equal(checked.size, systemCount);
}

test('supports every shape and valid size endpoint with distinct sites and connected sparse lanes', async () => {
  const { GALAXY_SHAPES, GALAXY_LIMITS, generateGalaxy } = await simulation;
  for (const shape of GALAXY_SHAPES) {
    for (const seed of [0, 1, 0xffffffff, 'Frost & Ember', 'An empty sector']) {
      for (const systemCount of [GALAXY_LIMITS.minSystems, 117, GALAXY_LIMITS.maxSystems]) {
        const galaxy = generateGalaxy({ seed, shape, systemCount });
        assert.equal(galaxy.seed, seed);
        assert.equal(galaxy.shape, shape);
        graphAssertions(galaxy, GALAXY_LIMITS);
      }
    }
  }
});

test('generates visibly distinct shapes rather than relabelling one layout', async () => {
  const { generateGalaxy } = await simulation;
  const options = { seed: 'A new frontier', systemCount: 384 };
  const ring = generateGalaxy({ ...options, shape: 'ring' }).systems;
  assert.ok(ring.every(({ x, y }) => x ** 2 + y ** 2 > 2100 ** 2));
  const ellipse = generateGalaxy({ ...options, shape: 'elliptical' }).systems;
  assert.ok(ellipse.every(({ y }) => Math.abs(y) < 2700));
  const clusters = generateGalaxy({ ...options, shape: 'clusters' }).systems;
  assert.ok(clusters.filter(({ x, y }) => Math.abs(x) > 700 && Math.abs(y) > 700).length > .8 * clusters.length);
  assert.notDeepEqual(generateGalaxy(options).systems, generateGalaxy({ ...options, seed: 1 }).systems);
});

test('rejects unsupported, ambiguous and unbounded inputs before generation', async () => {
  const { generateGalaxy, GALAXY_LIMITS } = await simulation;
  for (const input of [undefined, null, [], 'x']) assert.throws(() => generateGalaxy(input), TypeError);
  for (const seed of [undefined, '', '  ', 'with\nnewline', '\x7f', '☀', 'x'.repeat(GALAXY_LIMITS.maxSeedLength + 1), -1, 0x100000000, 1.5, Infinity, NaN, true, {}, 1n]) {
    assert.throws(() => generateGalaxy({ seed }), RangeError);
  }
  for (const shape of ['', null, {}, 'toString', 'constructor', 'SPIRAL']) assert.throws(() => generateGalaxy({ seed: 0, shape }), RangeError);
  for (const systemCount of [null, 15, 385, 15.9, NaN, Infinity, '96', true]) {
    assert.throws(() => generateGalaxy({ seed: 0, systemCount }), RangeError);
  }
});

test('matches v1 replay fixtures and isolates independent calls', async () => {
  const { generateGalaxy, GALAXY_VERSION, GALAXY_LIMITS } = await simulation;
  const options = { seed: 'Meridian crossing' };
  const galaxy = generateGalaxy(options);
  assert.equal(GALAXY_VERSION, 1);
  assert.equal(galaxy.version, GALAXY_VERSION);
  assert.equal(galaxy.systemCount, GALAXY_LIMITS.defaultSystems);
  const buffer = JSON.stringify(galaxy);
  assert.equal(createHash('sha256').update(buffer).digest('hex'), '89b2dd101818c3c11e081c72ae53809685d76c9726bab883ee40ed94e9cf5cb9');
  assert.equal(JSON.stringify(generateGalaxy(options)), buffer);
  galaxy.systems[0].x = 0;
  galaxy.lanes.pop();
  assert.equal(JSON.stringify(generateGalaxy(options)), buffer);
  assert.notDeepEqual(generateGalaxy({ seed: '0' }).systems, generateGalaxy({ seed: 0 }).systems);
});

test('produces identical replay data in a separate worker', async () => {
  const { generateGalaxy } = await simulation;
  const options = { seed: 'Worker replay', shape: 'clusters', systemCount: 384 };
  const script = `
    import { parentPort, workerData } from 'node:worker_threads';
    const { generateGalaxy } = await import(workerData.module);
    parentPort.postMessage(generateGalaxy(workerData.options));
  `;
  const worker = new Worker(new URL('data:text/javascript,' + encodeURIComponent(script)), { workerData: { module: galaxyModule.href, options } });
  try {
    const actual = await new Promise((resolve, reject) => {
      worker.once('message', resolve);
      worker.once('error', reject);
      worker.once('exit', code => reject(new Error('Worker exited before producing a map: ' + code)));
    });
    assert.deepEqual(actual, generateGalaxy(options));
  } finally {
    await worker.terminate();
  }
});

test('barred spirals have a dense core bar and irregular layouts have unequal lobes', async () => {
  const { generateGalaxy } = await simulation;
  const options = { seed: 'Tidal crossing atlas', systemCount: 384 };
  const barred = generateGalaxy({ ...options, shape: 'barred-spiral' }).systems;
  assert.ok(barred.filter(({x,y})=>Math.abs(x)<2240&&Math.abs(y)<630).length >= 110);
  assert.ok(barred.some(({x,y})=>x>2000&&y>1950));
  assert.ok(barred.some(({x,y})=>x<-2000&&y<-1950));
  const irregular = generateGalaxy({ ...options, shape: 'irregular' }).systems;
  assert.ok(irregular.filter(({x,y})=>x<800&&y<500).length >= 165);
  assert.ok(irregular.filter(({x,y})=>x>1750&&y>1200).length >= 60);
  assert.equal(irregular.filter(({x,y})=>x < -2300 && y > 1200).length,0);
});
