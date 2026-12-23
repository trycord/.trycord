'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {setTimeout:delay}=require('node:timers/promises');
const {createExecutor}=require('../../src/services/cpu-executor');
const {wordsOf}=require('../../src/services/search-words');
const texts=Array.from({length:192},(_,i)=>'Romanian: BUCUREȘTI ȘTEFAN, ελληνικά. Test-'+i+' repeated repeated');
const policy={cpuThreads:2,cpuThreadHeapMb:48,cpuThreadQueueMax:4,cpuThreadIdleMs:1000};
test('single-mode stays on main thread and returns exact unicode tokenization',async()=>{
 const x=createExecutor({...policy,cpuThreads:0});
 try{assert.deepEqual(await x.tokenizeMany(texts),texts.map(wordsOf));assert.equal(x.snapshot().spawned,0);}finally{await x.stop();}
});
test('multi mode genuinely uses independent worker threads; both modes return same words',async()=>{
 const x=createExecutor(policy);
 try{
  assert.deepEqual(await x.tokenizeMany(texts),texts.map(wordsOf));
  const stats=x.snapshot();assert.equal(stats.mode,'multi');assert.equal(stats.spawned,2);
  assert.equal(stats.distinctWorkerThreads,2);assert.equal(stats.peakActive,2);assert.equal(stats.completed,3);
  assert.equal(stats.inlineBatches,0);
  await delay(1200);assert.equal(x.snapshot().workerCount,0,'idle workers released');
 }finally{await x.stop();}
});
test('bounded queue rejects pressure and shuts down without losing promises or leaking workers',async()=>{
 const x=createExecutor({...policy,cpuThreads:1,cpuThreadQueueMax:1});
 try{
  const outputs=await Promise.allSettled(Array.from({length:8},()=>x.tokenizeMany(['hello world'])));
  assert.equal(outputs.filter(r=>r.status==='fulfilled').length,2);
  assert.equal(outputs.filter(r=>r.status==='rejected').length,6);
  assert.ok(outputs.filter(r=>r.status==='rejected').every(r=>/saturated/.test(String(r.reason))));
  assert.equal(x.snapshot().peakActive,1);
 }finally{await x.stop();}
 assert.equal(x.snapshot().workerCount,0);
 await assert.rejects(x.tokenizeMany(['hello']),/stopped/);
});
