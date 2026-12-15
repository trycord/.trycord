import {randomUUID} from 'node:crypto';
import {bridgeAction,bridgeMission,stations,terminal,tickBridge} from './simulation.mjs';

const STEP_MS=50;
const STALE_LOBBY_MS=10*60_000;
const STALE_RESULT_MS=2*60_000;
const ACTION_INTERVAL_MS=75;
const MAX_STEPS=2300;
const allowedStations=new Set(stations);
const allowedOrders=new Set(['standby','intercept','recover','return','dock']);
const allowedCourses=new Set(['direct','sheltered','hold']);
const allowedBuses=new Set(['drive','shield','comms','cooling']);
const stationFor=Object.freeze({
  order:'captain',course:'navigation',throttle:'navigation',
  power:'engineering',repair:'engineering',scan:'tactical',shield:'tactical',
  analyze:'science',authenticate:'comms',transfer:'comms',clearance:'comms',
});

function parseAction(input){
  if(!input||typeof input!=='object'||Array.isArray(input)||
    (Object.getPrototypeOf(input)!==Object.prototype&&Object.getPrototypeOf(input)!==null)||
    !Object.hasOwn(input,'type')||typeof input.type!=='string'||!Object.hasOwn(stationFor,input.type))return null;
  const {type}=input;
  const keys=Object.keys(input);
  const exactly=(...values)=>keys.length===values.length&&values.every(value=>Object.hasOwn(input,value));
  if(type==='order'&&exactly('type','value')&&allowedOrders.has(input.value))return {type,value:input.value};
  if(type==='course'&&exactly('type','value')&&allowedCourses.has(input.value))return {type,value:input.value};
  if(type==='throttle'&&exactly('type','value')&&Number.isFinite(input.value)&&input.value>=0&&input.value<=1)return {type,value:input.value};
  if(type==='power'&&exactly('type','bus','delta')&&allowedBuses.has(input.bus)&&(input.delta===1||input.delta===-1))
    return {type,bus:input.bus,delta:input.delta};
  if(!['order','course','throttle','power'].includes(type)&&exactly('type'))return {type};
  return null;
}
const fail=code=>({ok:false,code});
const allowAdmission=()=>true;
const stringId=id=>typeof id==='string'&&id.length>0&&id.length<=160;
const cap=(n,limit,name)=>{
  if(!Number.isSafeInteger(n)||n<1||n>limit)throw new TypeError(`Invalid Bridge ${name}`);
  return n;
};

export function createBridgeSessions({now=Date.now,canAccess,maxSessions=24,maxPerScope=1,maxPerUser=2}={}){
  if(typeof now!=='function'||typeof canAccess!=='function')throw new TypeError('Bridge requires a clock and access check');
  cap(maxSessions,128,'session capacity');cap(maxPerScope,12,'scope capacity');cap(maxPerUser,12,'user capacity');
  const records=new Map();
  let timeFloor=0;
  const clock=()=>{
    const value=now();
    if(Number.isFinite(value))timeFloor=Math.max(timeFloor,Math.floor(value));
    return timeFloor;
  };
  async function allowed(scope,userId){
    if(!stringId(scope)||!stringId(userId))return false;
    try{return await canAccess(scope,userId)===true;}catch{return false;}
  }
  function advance(record,at){
    if(record.status!=='playing')return;
    if(at<=record.tickAt)return;
    const steps=Math.min(MAX_STEPS,Math.floor((at-record.tickAt)/STEP_MS));
    if(steps<=0)return;
    const assignments=Object.fromEntries(stations.map(station=>[station,record.seats[station]===null?'crew':'player']));
    for(let i=0;i<steps;i++){
      record.ship=tickBridge(record.ship,assignments,STEP_MS/1000);
      record.tickAt+=STEP_MS;
      record.version++;
      if(terminal(record.ship)){
        record.status='finished';
        record.finishedAt=record.tickAt;
        break;
      }
    }
  }
  function sweep(){
    const at=clock();
    for(const [id,record] of records){
      advance(record,at);
      if(!record.members.size||record.status==='finished'&&at-record.finishedAt>=STALE_RESULT_MS||
        record.status==='lobby'&&at-record.activeAt>=STALE_LOBBY_MS)records.delete(id);
    }
    return records.size;
  }
  function remove(record,id){
    if(!record.members.delete(id))return;
    for(const station of stations)if(record.seats[station]===id)record.seats[station]=null;
    if(record.hostId===id)record.hostId=record.members.keys().next().value??null;
    if(!record.members.size)records.delete(record.id);
    else record.version++;
  }
  function snapshot(record,viewerId){
    return {id:record.id,scope:record.scope,status:record.status,hostId:record.hostId,
      version:record.version,serverTime:clock(),viewerId,nextSequence:record.members.get(viewerId).lastSequence+1,memberIds:[...record.members.keys()],seats:{...record.seats},
      ship:structuredClone(record.ship)};
  }
  const ok=(record,userId)=>({ok:true,session:snapshot(record,userId)});
  function lookup(id){
    if(!stringId(id))return null;
    return records.get(id)??null;
  }
  async function member(id,actor){
    const record=lookup(id);
    if(!record||!record.members.has(actor))return fail('not-found');
    const grant=await allowed(record.scope,actor);
    if(lookup(id)!==record||!record.members.has(actor))return fail('not-found');
    if(!grant){remove(record,actor);return fail('not-found');}
    sweep();
    if(lookup(id)!==record)return fail('not-found');
    return {ok:true,record};
  }
  function memberships(userId){
    let result=0;
    for(const record of records.values())if(record.members.has(userId))result++;
    return result;
  }
  async function create(scope,actor,canAdmit=allowAdmission){
    if(!await allowed(scope,actor))return fail('not-found');
    sweep();
    if(records.size>=maxSessions||memberships(actor)>=maxPerUser||
      [...records.values()].filter(record=>record.scope===scope).length>=maxPerScope)return fail('capacity');
    if(!canAdmit())return fail('draining');
    const at=clock(),id=randomUUID();
    const record={id,scope,status:'lobby',hostId:actor,version:1,activeAt:at,tickAt:at,finishedAt:null,
      members:new Map([[actor,{nextActionAt:0,lastSequence:-1}]]),
      seats:Object.fromEntries(stations.map(station=>[station,station==='captain'?actor:null])),ship:bridgeMission()};
    records.set(id,record);
    return ok(record,actor);
  }
  async function join(id,actor,canAdmit=allowAdmission){
    const record=lookup(id);
    if(!record)return fail('not-found');
    const grant=await allowed(record.scope,actor);
    if(lookup(id)!==record)return fail('not-found');
    if(!grant){remove(record,actor);return fail('not-found');}
    sweep();
    if(lookup(id)!==record)return fail('not-found');
    if(record.members.has(actor))return ok(record,actor);
    if(!canAdmit())return fail('draining');
    if(record.status!=='lobby')return fail('not-lobby');
    if(record.members.size>=stations.length||memberships(actor)>=maxPerUser)return fail('capacity');
    record.members.set(actor,{nextActionAt:0,lastSequence:-1});
    record.activeAt=clock();record.version++;
    return ok(record,actor);
  }
  async function discover(scope,actor){
    if(!await allowed(scope,actor))return fail('not-found');
    sweep();
    const matches=[...records.values()].filter(r=>r.scope===scope);
    const record=matches.find(r=>r.members.has(actor))??matches.find(r=>r.status==='lobby')??matches.at(-1);
    return {ok:true,session:record?{id:record.id,status:record.status}:null};
  }
  async function view(id,actor){
    const result=await member(id,actor);
    return result.ok?ok(result.record,actor):result;
  }
  async function assign(id,actor,station,userId){
    const result=await member(id,actor);
    if(!result.ok)return result;
    const r=result.record;
    if(r.hostId!==actor)return fail('host-only');
    if(r.status!=='lobby'&&r.status!=='playing')return fail('finished');
    if(!allowedStations.has(station)||userId!==null&&(!stringId(userId)||!r.members.has(userId)))return fail('invalid-seat');
    if(userId!==null){
      const grant=await allowed(r.scope,userId);
      if(lookup(id)!==r||r.hostId!==actor||!r.members.has(actor)||!r.members.has(userId))return fail('not-found');
      if(!grant){remove(r,userId);return fail('invalid-seat');}
      if(r.status==='finished')return fail('finished');
      if(!await allowed(r.scope,actor))return fail('not-found');
      if(lookup(id)!==r||r.hostId!==actor||!r.members.has(userId)||r.status==='finished')return fail('not-found');
    }
    if(r.seats[station]===userId)return ok(r,actor);
    if(userId!==null)for(const other of stations)if(r.seats[other]===userId)r.seats[other]=null;
    r.seats[station]=userId;
    r.activeAt=clock();r.version++;
    return ok(r,actor);
  }
  async function start(id,actor,canAdmit=allowAdmission){
    const result=await member(id,actor);
    if(!result.ok)return result;
    const r=result.record;
    if(r.hostId!==actor)return fail('host-only');
    if(r.status!=='lobby')return fail('not-lobby');
    if(!canAdmit())return fail('draining');
    r.status='playing';r.tickAt=clock();r.version++;
    return ok(r,actor);
  }
  async function act(id,actor,input,sequence){
    const result=await member(id,actor);
    if(!result.ok)return result;
    const r=result.record;
    if(r.status!=='playing')return fail('not-playing');
    const action=parseAction(input);
    if(!action||!Number.isSafeInteger(sequence)||sequence<0)return fail('invalid-action');
    if(r.seats[stationFor[action.type]]!==actor)return fail('wrong-station');
    const seat=r.members.get(actor);
    if(sequence<=seat.lastSequence)return fail('stale-action');
    const at=clock();
    if(at<seat.nextActionAt)return fail('rate-limit');
    seat.lastSequence=sequence;seat.nextActionAt=at+ACTION_INTERVAL_MS;
    const ship=bridgeAction(r.ship,action);
    if(ship===r.ship)return fail('unavailable');
    r.ship=ship;r.version++;
    return ok(r,actor);
  }
  function leave(id,actor){
    const record=lookup(id);
    if(!record||!record.members.has(actor))return fail('not-found');
    advance(record,clock());remove(record,actor);
    return {ok:true};
  }
  async function reconcile({scope,userId}={}){
    const targets=[...records.values()].filter(r=>scope===undefined||r.scope===scope);
    let removed=0;
    for(const r of targets){
      for(const actor of [...r.members.keys()]){
        if(userId!==undefined&&actor!==userId)continue;
        if(!await allowed(r.scope,actor)&&lookup(r.id)===r&&r.members.has(actor)){
          advance(r,clock());remove(r,actor);removed++;
        }
      }
    }
    sweep();
    return removed;
  }
  function closeScope(scope){
    if(!stringId(scope))return 0;
    let removed=0;
    for(const r of records.values())if(r.scope===scope){records.delete(r.id);removed++;}
    return removed;
  }
  return Object.freeze({create,join,discover,view,assign,start,act,leave,reconcile,closeScope,sweep});
}
