import { performance } from 'node:perf_hooks';
import { arch, cpus } from 'node:os';
import { createRequire } from 'node:module';
import * as motion from '../src/services/voice/relay-motion.mjs';
import * as projectiles from '../src/services/voice/relay-projectiles.mjs';

const require=createRequire(import.meta.url);
const {createMatch,stepMatch,matchSnapshot}=require('../src/services/voice/relay-match');
const {createRelayBot}=require('../src/services/voice/relay-bot-controller');
const maps=require('../src/services/voice/relay-maps.json');
const tickMs=60;
const ms=x=>Math.round(x*1000)/1000;

function run(map, human) {
  const members=Array.from({length:10},(_,i)=>'seat'+i);
  const playerIds=new Set(human?members.slice(1):members);
  const game=createMatch([members.slice(0,5),members.slice(5)],0,map.id,motion,false,true,projectiles);
  const controllers=[...playerIds].map((id,slot)=>createRelayBot(id,slot,playerIds,'veteran'));
  const time=[];
  let bytes=0, simulatedMs=0;
  const cpu=process.cpuUsage();
  for(let at=tickMs;at<=90_000;at+=tickMs){
    const start=performance.now();
    for(const bot of controllers)bot(game,at);
    stepMatch(game,at);
    time.push(performance.now()-start);
    // Dry-serialize one shared game snapshot, not per-socket gateway traffic.
    bytes+=Buffer.byteLength(JSON.stringify(matchSnapshot(game)));
    simulatedMs=at;
    if(game.phase==='finished')break;
  }
  const elapsedCpu=process.cpuUsage(cpu);
  time.sort((a,b)=>a-b);
  return {map:map.id,bots:controllers.length,idleHuman:human,
    simulatedMs,ticks:time.length,phase:game.phase,score:game.scores,
    p95TickMs:ms(time[Math.ceil(time.length*.95)-1]),maxTickMs:ms(time.at(-1)),
    cpuMs:ms((elapsedCpu.user+elapsedCpu.system)/1000),meanSnapshotBytes:Math.round(bytes/time.length)};
}

const samples=[];
for(const map of maps){
  for(const human of [true,false])samples.push(run(map,human));
}
console.log(JSON.stringify({profile:'Veteran',tickMs,arch:arch(),cpu:cpus()[0]?.model,
  rssMiB:ms(process.memoryUsage.rss()/1048576),samples},null,2));
