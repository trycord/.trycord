'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter, once } = require('node:events');
const { Worker } = require('node:worker_threads');
const { performance } = require('node:perf_hooks');
const { createStressController } = require('../../src/services/runtime-stress');
const healthy = { maxThreads: 2, free: 1024 * 1048576, temperature: 42 };
const body = (c, extra = {}) => ({ confirmation: 'start local stress test', nonce: c.status().nonce, durationSeconds: 5, threads: 1, dutyPercent: 25, ...extra });
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
function mockWorker() {
  const worker = new EventEmitter();
  worker.terminate = async () => { worker.terminated = true; };
  return worker;
}
test('requires confirmation, valid challenge, approved presets and health; no arbitrary load', async () => {
  let host = { ...healthy }, spawned = 0;
  const c = createStressController({ inspect: () => host, spawn: () => { spawned++; return mockWorker(); } });
  for (const extra of [{ nonce: 'wrong' }, { confirmation: true }, { durationSeconds: 21 }, { threads: 99 }, { dutyPercent: 100 }, { threads: '1' }]) {
    await assert.rejects(c.start(body(c, extra), async () => {}), e => e.code === 'VALIDATION_ERROR');
  }
  for (const override of [{ maxThreads: 0 }, { temperature: 75 }, { free: 0 }]) {
    host = { ...healthy, ...override };
    assert.equal(c.status().available, false);
    await assert.rejects(c.start(body(c), async () => {}), e => e.code === 'FEATURE_DISABLED');
  }
  assert.equal(spawned, 0);
});
test('single reservation before audit; rejects concurrent and stale actions; waits for all worker exits', async () => {
  const workers = [];
  const c = createStressController({ inspect: () => healthy, spawn: () => { const w = mockWorker(); workers.push(w); return w; } });
  let release;
  const request = c.start(body(c,{threads: 2}), () => new Promise(resolve => { release = resolve; }));
  assert.equal(c.status().run.state, 'starting');
  await assert.rejects(c.start(body(c), async () => {}), e => e.code === 'CONFLICT');
  assert.equal(workers.length, 0);
  release(); await request;
  assert.equal(workers.length, 2);
  assert.throws(() => c.stop('other-run'), e => e.code === 'CONFLICT');
  const id = c.status().run.id;
  assert.equal(c.stop(id).run.state, 'stopping');
  assert.ok(workers.every(w => w.terminated));
  workers[0].emit('exit', 1);
  assert.equal(c.status().run.state,'stopping');
  workers[1].emit('exit', 1);
  assert.equal(c.status().run.state,'stopped');
  assert.ok(c.status().cooldownMs > 59000);
  assert.equal(c.status().available, false);
});
test('audit failure and cancellation before audit resolves never launch', async () => {
  let launched = 0;
  const c = createStressController({ inspect: () => healthy, spawn: () => { launched++; return mockWorker(); } });
  await assert.rejects(c.start(body(c), async () => { throw new Error('audit unavailable'); }));
  assert.equal(c.status().run.state, 'failed');
  const d = createStressController({ inspect: () => healthy, spawn: () => { launched++; return mockWorker(); } });
  let finish;
  const promise = d.start(body(d), () => new Promise(resolve => { finish = resolve; }));
  d.stop(d.status().run.id); finish();
  await assert.rejects(promise, e => e.code === 'CONFLICT');
  assert.equal(launched, 0);
});
test('temperature interlock aborts; shutdown terminates local workers', async () => {
  let host = {...healthy};
  const worker = mockWorker();
  const c = createStressController({ inspect: () => host, spawn: () => worker });
  await c.start(body(c), async () => {});
  worker.emit('message', { operations: 123 });
  host.temperature = 78;
  await wait(600);
  assert.equal(c.status().run.state, 'stopping');
  assert.equal(worker.terminated, true);
  worker.emit('exit', 1);
  assert.equal(c.status().run.state, 'aborted');
  assert.match(c.status().run.reason,/75/);
  assert.equal(c.status().run.operations,123);
  const w = mockWorker();
  const d = createStressController({ inspect: () => healthy, spawn: () => w });
  await d.start(body(d), async () => {}); d.close();
  assert.equal(w.terminated, true); w.emit('exit', 1);
  assert.equal(d.status().available, false);
});
test('worker independently finishes a real bounded workload while the API event loop cannot respond', async () => {
  const messages = [];
  const start = performance.now(), deadline = start + 1200;
  const worker = new Worker(require.resolve('../../src/services/runtime-stress-worker'), {
    workerData:{durationMs:1200, deadlineMs:deadline, busyMs:25}, env:{}, execArgv:[],
  });
  worker.on('message', message => messages.push(message));
  const exit = once(worker,'exit');
  // Simulate the parent being unable to process any HTTP or IPC for longer than the workload.
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,2000);
  assert.deepEqual(await exit,[0]);
  const final = messages.at(-1);
  assert.ok(final.operations > 0);
  assert.ok(final.finishedAt <= deadline + 150, `worker ended at ${final.finishedAt}, deadline ${deadline}`);
  assert.ok(performance.now() - start >= 2000);
  console.log('independent deadline proof', { operations:final.operations, workerElapsedMs:Math.round(final.finishedAt-start), parentBlockedMs:2000 });
});
test('a normal full five-second workload completes and returns finite measured results', async () => {
  const c = createStressController({ inspect: () => healthy });
  await c.start(body(c), async () => {});
  for (let i=0;i<80 && c.status().run.state==='running';i++) await wait(100);
  const status=c.status();
  assert.equal(status.run.state,'completed');
  assert.ok(status.run.elapsedMs>=4900 && status.run.elapsedMs<=5000);
  assert.ok(status.run.operations>0 && status.run.hashesPerSecond>0);
  assert.ok(status.run.samples.length>=2);
  assert.ok(status.cooldownMs>0);
  c.close();
});
