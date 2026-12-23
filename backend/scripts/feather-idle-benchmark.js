#!/usr/bin/env node
'use strict';
// Disposable loopback SQLite instance; no production settings or connections.
const { startInstance } = require('../tests/helpers/instance');
const {setTimeout:delay}=require('node:timers/promises');
const {performance}=require('node:perf_hooks');
async function main(){
 const profile=process.argv[2];if(!['core','feather','performance'].includes(profile))throw new Error('Provide core, feather or performance');
 const inst=await startInstance({jobs:false,client:false,publicSite:false,env:{TRYCORD_RESOURCE_PROFILE:profile,JOBS_WORKERS:'4'}});
 const jobs=require('../src/services/jobs');
 try{
   let handledAt = 0;jobs.register('benchmark_probe',async()=>{handledAt=performance.now();});
   await jobs.start();await delay(100); // separate boot timing from idle.
   const before=jobs.runtimeSnapshot(),cpuStart=process.cpuUsage(),started=performance.now();
   const rss=[];
   for(let i=0;i<12;i++){await delay(1000);rss.push(process.memoryUsage.rss());}
   const elapsed=performance.now()-started,cpu=process.cpuUsage(cpuStart),after=jobs.runtimeSnapshot();
   const enqueueAt=performance.now();await jobs.enqueue('benchmark_probe',{});
   while(!handledAt&&performance.now()-enqueueAt<5000)await delay(10);
   if(!handledAt)throw new Error('queued job did not wake');
   rss.sort((a,b)=>a-b);
   console.log('FEATHER_MEASUREMENT '+JSON.stringify({profile,host:before.host,policy:before.policy,elapsedMs:elapsed,
      claimQueries:after.counters.claimQueries-before.counters.claimQueries,
      emptyPolls:after.counters.emptyPolls-before.counters.emptyPolls,
      cpuOneCorePercent:(cpu.user+cpu.system)/(elapsed*10),rssMedianMiB:rss[Math.ceil(rss.length/2)-1]/1048576,
      rssPeakMiB:rss.at(-1)/1048576,localJobWakeMs:handledAt-enqueueAt,scope:'disposable x86-64 cloud SQLite, jobs-only idle, no clients; not a Pi benchmark'}));
 }finally{await jobs.stop();await inst.stop();}
}
main().catch(e=>{console.error(e.message);process.exitCode=1;});
