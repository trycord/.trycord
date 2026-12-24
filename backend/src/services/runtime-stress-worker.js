'use strict';
// Fixed local CPU workload; no requests, credentials, database or disk writes.
// A worker independently stops at its monotonic deadline even if IPC stalls.
const { parentPort, workerData } = require('node:worker_threads');
const { performance } = require('node:perf_hooks');
const { createHash } = require('node:crypto');
const input = Buffer.alloc(4096, 0x54);
const pause = new Int32Array(new SharedArrayBuffer(4));
const deadline = Math.min(performance.now() + workerData.durationMs, workerData.deadlineMs);
let operations = 0, last = performance.now();
while (performance.now() < deadline) {
  const pulse = performance.now() + workerData.busyMs;
  while (performance.now() < pulse && performance.now() < deadline) {
    createHash('sha256').update(input).digest();
    operations++;
  }
  if (performance.now() - last >= 250) {
    parentPort.postMessage({ operations }); last = performance.now();
  }
  Atomics.wait(pause, 0, 0, Math.min(100 - workerData.busyMs, Math.max(0, deadline - performance.now())));
}
parentPort.postMessage({ operations, finishedAt: performance.now() });
