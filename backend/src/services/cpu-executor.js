'use strict';

const path = require('node:path');
const { Worker } = require('node:worker_threads');
const { wordsOf } = require('./search-words');

const MAX_BYTES = 1024 * 1024;
const MAX_ITEMS = 64;
const TASK_TIMEOUT_MS = 30000;

function createExecutor(policy) {
  const threadCount = policy.cpuThreads;
  const maxQueue = policy.cpuThreadQueueMax;
  const slots = new Set(), pending = [];
  let closed = false, sequence = 0, submitted = 0, completed = 0, failed = 0, spawned = 0, inline = 0, peak = 0;
  let threadIds = new Set();

  function remove(slot, reason) {
    if (!slots.delete(slot)) return;
    clearTimeout(slot.idleTimer);
    const task = slot.task; slot.task = null;
    if (task) { clearTimeout(task.timer); failed++; task.reject(new Error(reason)); }
    void slot.worker.terminate().catch(()=>{});
  }
  function retire(slot) {
    slot.worker.unref();
    slot.idleTimer = setTimeout(()=> { if (!slot.task) remove(slot,'CPU worker idle retirement'); },policy.cpuThreadIdleMs);
    slot.idleTimer.unref?.();
  }
  function pump() {
    while (!closed && pending.length) {
      let slot = [...slots].find(s=>!s.task);
      if (!slot && slots.size < threadCount) {
        try {
          const worker = new Worker(path.join(__dirname,'cpu-worker.js'), {
            env: {}, execArgv: [], resourceLimits: { maxOldGenerationSizeMb: policy.cpuThreadHeapMb, maxYoungGenerationSizeMb: 16 },
          });
          slot = { worker, task:null, idleTimer:null }; slots.add(slot); spawned++;
          const own = slot;
          worker.on('message', result => {
            const task = own.task;
            if (!task || !result || result.id !== task.id ||
              (result.error !== true && (!Array.isArray(result.words) || result.words.length !== task.texts.length ||
               !result.words.every(row=>Array.isArray(row)&&row.every(word=>typeof word==='string'))))) {
              remove(own,'Invalid CPU worker response'); pump(); return;
            }
            clearTimeout(task.timer); own.task=null;
            if (Number.isSafeInteger(result.threadId) && result.threadId > 0) {
              // Store bounded process-lifetime evidence, not unbounded historical IDs.
              if (threadIds.size >= 128) threadIds = new Set();
              threadIds.add(result.threadId);
            }
            if (result.error) { failed++; task.reject(new Error('CPU task failed')); }
            else { completed++;task.resolve(result.words); }
            retire(own);pump();
          });
          worker.on('error',()=>{remove(own,'CPU worker failed');pump();});
          worker.on('exit',()=>{remove(own,'CPU worker exited');pump();});
        } catch { const failedTask=pending.shift();failed++;failedTask.reject(new Error('CPU worker unavailable'));continue; }
      }
      if (!slot) return;
      clearTimeout(slot.idleTimer);
      const task = pending.shift(); slot.task = task; slot.worker.ref();
      task.timer = setTimeout(()=>{remove(slot,'CPU task exceeded time budget');pump();},TASK_TIMEOUT_MS);
      try { slot.worker.postMessage({id:task.id,texts:task.texts}); }
      catch { remove(slot,'CPU task submission failed'); }
      peak=Math.max(peak,[...slots].filter(s=>s.task).length);
    }
  }
  function submit(texts) {
    if (closed) return Promise.reject(new Error('CPU executor stopped'));
    if (texts.length > MAX_ITEMS || texts.reduce((n,text)=>n+Buffer.byteLength(text,'utf8'),0) > MAX_BYTES)
      return Promise.reject(new Error('CPU task exceeds bounded input budget'));
    if (!threadCount) { inline++; return Promise.resolve(texts.map(wordsOf)); }
    if (pending.length >= maxQueue) return Promise.reject(new Error('CPU executor queue is saturated'));
    submitted++;
    return new Promise((resolve,reject)=>{pending.push({id:++sequence,texts,resolve,reject,timer:null});pump();});
  }

  async function tokenizeMany(texts) {
    if (closed) throw new Error('CPU executor stopped');
    // Keep at most threads+queue chunks outstanding; no unbounded Promise.all.
    const out = [];
    let chunk = [], bytes = 0, batch = [];
    async function flush() {
      if (!chunk.length) return;
      const task=submit(chunk);void task.catch(()=>{});batch.push(task);chunk=[];bytes=0;
      if (batch.length >= Math.max(1, Math.min(threadCount || 1, maxQueue))) {
        const results=await Promise.all(batch);batch=[];for(const rows of results)out.push(...rows);
      }
    }
    for (const input of texts) {
      if (closed) throw new Error('CPU executor stopped');
      const text=String(input || '');
      const n=Buffer.byteLength(text,'utf8');
      if (n > MAX_BYTES) {
        // Preserve the tokenization contract for a legacy oversized message,
        // without ever sending unbounded input through the worker queue.
        await flush();const results=await Promise.all(batch);batch=[];for(const rows of results)out.push(...rows);
        inline++;out.push(wordsOf(text));continue;
      }
      if (chunk.length >= MAX_ITEMS || bytes + n > MAX_BYTES) await flush();
      chunk.push(text);bytes += n;
    }
    await flush();const final=await Promise.all(batch);for(const rows of final)out.push(...rows);
    return out;
  }

  return {
    tokenizeMany,
    snapshot(){return {mode:threadCount?'multi':'single',configuredThreads:threadCount,spawned,active:[...slots].filter(s=>s.task).length,
      workerCount:slots.size,queued:pending.length,peakActive:peak,submitted,completed,failed,inlineBatches:inline,distinctWorkerThreads:threadIds.size};},
    async stop(){
      if (closed) return;closed=true;
      for(const task of pending.splice(0)){failed++;task.reject(new Error('CPU executor stopped'));}
      const remaining=[...slots].map(slot=>{clearTimeout(slot.idleTimer);if(slot.task){clearTimeout(slot.task.timer);failed++;slot.task.reject(new Error('CPU executor stopped'));}slots.delete(slot);return slot.worker.terminate();});
      await Promise.allSettled(remaining);
    },
  };
}

let executor;
function start(policy) { if (executor) throw new Error('CPU executor already started'); executor=createExecutor(policy); }
function snapshot() { return executor?.snapshot() || {mode:'single',configuredThreads:0,workerCount:0,active:0,queued:0}; }
async function tokenizeMany(texts) { return executor ? executor.tokenizeMany(texts) : texts.map(wordsOf); }
async function stop() { const instance=executor;executor=undefined;await instance?.stop(); }
module.exports = {createExecutor,start,snapshot,tokenizeMany,stop,MAX_BYTES,MAX_ITEMS};
