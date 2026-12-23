'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {calculate,cpuQuota}=require('../../src/services/runtime-budget');
const {createSampler}=require('../../src/services/runtime-metrics');

test('profiles cap optional work and retain explicit Core worker configuration',()=>{
  const base={workerCount:0,concurrentJobs:4,optionalBackfills:'auto',effectiveCpuCount:8};
  const f=calculate({...base,profile:'feather'});assert.deepEqual([f.workers,f.perKind,f.idleMinMs,f.idleMaxMs,f.optionalBackfills],[1,1,1000,8000,false]);
  assert.equal(calculate({...base,profile:'feather',workerCount:64,concurrentJobs:100}).workers,1);
  assert.equal(calculate({...base,profile:'core',workerCount:3}).workers,3);
  assert.equal(calculate({...base,profile:'performance',effectiveCpuCount:64}).workers,32);
  assert.equal(calculate({...base,profile:'core',workerCount:1e9}).workers,256);
  assert.equal(calculate({...base,profile:'feather',optionalBackfills:'on'}).optionalBackfills,true);
  assert.throws(()=>calculate({...base,profile:'enterprise'}),/Unsupported/);
});
test('cgroup quotas honor visible ancestor limits and fail unknown rather than inventing capacity',()=>{
  const files={'/proc/self/cgroup':'0::/tenant/worker','/sys/fs/cgroup/tenant/worker/cpu.max':'400000 100000','/sys/fs/cgroup/tenant/cpu.max':'150000 100000','/sys/fs/cgroup/cpu.max':'max 100000'};
  assert.equal(cpuQuota(f=>files[f]||''),1.5);
  assert.equal(cpuQuota(()=>''),null);
  const legacy={'/proc/self/cgroup':'3:cpu,cpuacct:/test','/sys/fs/cgroup/cpu/test/cpu.cfs_quota_us':'50000','/sys/fs/cgroup/cpu/test/cpu.cfs_period_us':'100000'};
  assert.equal(cpuQuota(f=>legacy[f]||''),0.5);
});
test('operational history is bounded, cumulative counters are explicit and sampling stops',()=>{
  let t=0, fn=null, cleared=0; const job={workers:2,active:1,waiting:1,cpuThreads:{workerCount:2,active:1,queued:3},counters:{claimQueries:7,emptyPolls:4,claimErrors:0,completed:3,retriesOrFailures:0}};
  const s=createSampler({capacity:3,intervalMs:1000,monotonic:()=>t,wall:()=>t,cpu:()=>({user:t*500,system:0}),
    elu:()=>({active:t*.3,idle:t*.7}),memory:()=>({rss:400,heapUsed:200,external:100}),jobState:()=>job,
    setTimer:callback=>{fn=callback;return 5;},clearTimer:()=>cleared++});
  s.start();s.start();assert.equal(s.snapshot().history[0].cpuOneCorePercent,null);
  for(let i=1;i<=5;i++){t=i*1000;fn();}
  const r=s.snapshot();assert.equal(r.sampleCount,3);assert.equal(r.history[0].timestamp,new Date(3000).toISOString());
  assert.equal(r.history[2].cpuOneCorePercent,50);assert.equal(r.history[2].eventLoopUtilization,.3);
  assert.equal(r.history[2].claimQueries,7);assert.equal(r.history[2].cpuThreadsQueued,3);assert.equal(r.history[2].rssBytes,400);
  r.history[2].rssBytes=0;assert.equal(s.snapshot().history[2].rssBytes,400);
  s.stop();s.stop();assert.equal(cleared,1);assert.equal(s.snapshot().sampleCount,0);
});

test('user-selected controls are consumed, CPU thread count is bounded by cores and visible memory',()=>{
  const base={profile:'performance',workerCount:999,concurrentJobs:999,optionalBackfills:'on',effectiveCpuCount:200,visibleMemoryBytes:64*1024**3,
    claimRate:100, idleMinMs:800,idleMaxMs:400,searchBatch:2000,searchDelayMs:750,embedBatch:90,embedIntervalMs:60000,
    federationDelivery:30,federationInbound:20,embedConcurrency:12,multithreading:true,threadCount:999,threadHeapMb:48,
    threadQueueMax:50,threadIdleMs:5000,metricsEnabled:false,metricsIntervalMs:5000,metricsHistorySamples:300};
  const r=calculate(base);
  assert.equal(r.workers,256);assert.equal(r.perKind,256);assert.equal(r.cpuThreads,128);assert.equal(r.claimRate,100);
  assert.equal(r.idleMaxMs,800);assert.equal(r.searchBackfillBatch,2000);assert.equal(r.embedBackfillBatch,90);
  assert.equal(r.federationDeliveryConcurrency,30);assert.equal(r.federationInboundConcurrency,20);assert.equal(r.embedBackfillConcurrency,12);
  assert.equal(r.cpuThreadQueueMax,50);assert.equal(r.cpuThreadIdleMs,5000);assert.equal(r.metricsEnabled,false);assert.equal(r.metricsHistorySamples,300);
  assert.equal(calculate({...base,visibleMemoryBytes:256*1048576}).cpuThreads,0);
  assert.equal(calculate({...base,multithreading:false}).cpuThreads,0);
  assert.equal(calculate({...base,profile:'feather'}).cpuThreads,1);
});
