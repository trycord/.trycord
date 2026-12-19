import {sampleScraplineRedBasin} from './scraplineRedBasin';
import type {ScraplineBlueprint,ScraplinePart} from './scraplineAssembly';
import {
  createScraplineSimulation, damageScraplinePart, stepScraplineSimulation,
  SCRAPLINE_CELL_METRES, SCRAPLINE_TICKS_PER_SECOND,
  type ScraplineInput, type ScraplineSimulation,
} from './scraplineSimulation';

export type ScraplineLocalSide='player'|'bot';
export type ScraplineLocalOutcome=ScraplineLocalSide|'draw';
export type ScraplineLocalInput=ScraplineInput&Readonly<{pulse?:boolean}>;
type Position=Readonly<{x:number;y:number;z:number}>;
export type ScraplineLocalPulse=Readonly<{
  source:ScraplineLocalSide;tick:number;from:Position;to:Position;
  kind:'miss'|'tag'|'break'|'core';
  target?:ScraplinePart['kind'];
}>;
export type ScraplineLocalMatch={
  player:ScraplineSimulation;bot:ScraplineSimulation;
  tick:number;durationTicks:number;remainingTicks:number;playerScore:number;botScore:number;
  playerReadyTick:number;botReadyTick:number;
  outcome:ScraplineLocalOutcome|null;
  lastPulse:ScraplineLocalPulse|null;
  /** Most recent signal from each side. Consumers can fade based on tick age. */
  pulses:Partial<Record<ScraplineLocalSide,ScraplineLocalPulse>>;
  shots:Partial<Record<ScraplineLocalSide,ScraplineProjectile>>;
};

export const SCRAPLINE_MATCH_HALF_EXTENT=18;
export const SCRAPLINE_PULSE_COOLDOWN_TICKS=54;
export const SCRAPLINE_PULSE_VISUAL_TICKS=14;
export const SCRAPLINE_PULSE_CHARGE_TICKS=9;
export type ScraplineProjectile={
  source:ScraplineLocalSide;readyAt:number;launchedAt:number|null;travel:number;
  from:Position;position:Position;direction:Position;mountCell:ScraplinePart;
};
const SIDES=['player','bot'] as const;
const BOLT_STEP=16/SCRAPLINE_TICKS_PER_SECOND;
const BOT_COOLDOWN=81;
const BOT_DELAY=28;
const RANGE=7.6;
const COMPONENT_HIT_WIDTH=.43;
const BOT_DISTANCE=5.1;
const SPAWN=8;
const CONTACT=1.28;
const clamp=(n:number,min:number,max:number)=>Math.max(min,Math.min(max,n));
const turn=(n:number)=>Math.atan2(Math.sin(n),Math.cos(n));
const part=(kind:ScraplinePart['kind'],x=0,y=0,z=0):ScraplinePart=>({x,y,z,kind,rotation:0,paint:4});

export const SCRAPLINE_TRAINING_BOT:ScraplineBlueprint=Object.freeze([
  part('core'),part('battery',0,1),part('wheel',-1),part('wheel',1),
  part('beam',0,0,1),part('armor',0,0,2),part('pulse',0,1,1),
].map(cell=>Object.freeze(cell)));

export function createScraplineLocalMatch(blueprint:ScraplineBlueprint,options:Readonly<{durationSeconds?:number}>={}):ScraplineLocalMatch {
  const duration=Number.isFinite(options.durationSeconds)?clamp(Math.round(options.durationSeconds!),30,60):45;
  const durationTicks=duration*SCRAPLINE_TICKS_PER_SECOND;
  return {
    player:createScraplineSimulation(blueprint,{arenaHalfExtent:SCRAPLINE_MATCH_HALF_EXTENT,groundHeight:sampleScraplineRedBasin,spawn:{x:0,z:-SPAWN}}),
    bot:createScraplineSimulation(SCRAPLINE_TRAINING_BOT,{arenaHalfExtent:SCRAPLINE_MATCH_HALF_EXTENT,groundHeight:sampleScraplineRedBasin,spawn:{x:0,z:SPAWN,yaw:Math.PI}}),
    tick:0,durationTicks,remainingTicks:durationTicks,playerScore:0,botScore:0,playerReadyTick:0,botReadyTick:BOT_DELAY,
    lastPulse:null,pulses:{},shots:{},outcome:null,
  };
}

export function scraplineMatchPartPosition(sim:ScraplineSimulation,part:Pick<ScraplinePart,'x'|'y'|'z'>):Position{
  return fromLocal(sim,{x:part.x*SCRAPLINE_CELL_METRES,y:part.y*SCRAPLINE_CELL_METRES,z:part.z*SCRAPLINE_CELL_METRES});
}

function botInput(match:ScraplineLocalMatch):ScraplineLocalInput{
  const a=match.bot.body,b=match.player.body;
  const dx=b.x-a.x,dz=b.z-a.z,dist=Math.hypot(dx,dz);
  const targetYaw=Math.atan2(dx,dz),error=turn(targetYaw-a.yaw);
  const phase=match.tick%330;
  // Little approach / ease / nose-around cycle. Never reads the player's input.
  const approach=dist>BOT_DISTANCE+1;
  const facing=clamp(1-Math.abs(error)*.52,.38,1);
  const movement=approach?.79:dist<BOT_DISTANCE-.7?-.33:phase<142?.18:-.14;
  return {throttle:movement*facing,steer:clamp(error*(movement<0?-1:1)*1.8,-1,1),
    pulse:!!scraplinePulsePart(match.bot.blueprint)&&dist<=RANGE+.5&&Math.abs(error)<.14&&match.tick>=match.botReadyTick};
}

function separate(a:ScraplineSimulation,b:ScraplineSimulation){
  const first=a.body,second=b.body;
  if(Math.abs(first.y-second.y)>1.1)return;
  const dx=second.x-first.x,dz=second.z-first.z,d=Math.hypot(dx,dz);
  if(d>=CONTACT)return;
  const nx=d>.001?dx/d:0,nz=d>.001?dz/d:1;
  const shift=(CONTACT-d)*.5;
  first.x=clamp(first.x-nx*shift,-SCRAPLINE_MATCH_HALF_EXTENT,SCRAPLINE_MATCH_HALF_EXTENT);
  first.z=clamp(first.z-nz*shift,-SCRAPLINE_MATCH_HALF_EXTENT,SCRAPLINE_MATCH_HALF_EXTENT);
  second.x=clamp(second.x+nx*shift,-SCRAPLINE_MATCH_HALF_EXTENT,SCRAPLINE_MATCH_HALF_EXTENT);
  second.z=clamp(second.z+nz*shift,-SCRAPLINE_MATCH_HALF_EXTENT,SCRAPLINE_MATCH_HALF_EXTENT);
  const closing=(first.vx-second.vx)*nx+(first.vz-second.vz)*nz;
  if(closing>0){
    first.vx-=nx*closing*.52;first.vz-=nz*closing*.52;
    second.vx+=nx*closing*.52;second.vz+=nz*closing*.52;
    first.speed=Math.hypot(first.vx,first.vz);second.speed=Math.hypot(second.vx,second.vz);
  }
}

/**
 * Shared cosmetic and gameplay pose for the first surviving upright repeater.
 */
export const SCRAPLINE_PIP_SCALE=.72;
export function scraplinePulseMount(parts:ScraplineBlueprint):Position {
  const part=scraplinePulsePart(parts);
  return part?{x:part.x*SCRAPLINE_CELL_METRES,y:(part.y-.5)*SCRAPLINE_CELL_METRES,z:part.z*SCRAPLINE_CELL_METRES}:{x:0,y:0,z:0};
}
export function scraplinePulsePart(parts:ScraplineBlueprint){return parts.find(part=>part.kind==='pulse'&&part.rotation<4);}
export function scraplinePulseYaw(part:ScraplinePart|undefined){return (part?.rotation??0)*Math.PI/2;}
function fromLocal(sim:ScraplineSimulation,local:Position):Position {
  const b=sim.body,sy=Math.sin(b.yaw),cy=Math.cos(b.yaw),sx=Math.sin(b.pitch),cx=Math.cos(b.pitch),sz=Math.sin(b.roll),cz=Math.cos(b.roll);
  const x=local.x*cz-local.y*sz,y=local.x*sz+local.y*cz;
  const h=y*cx-local.z*sx,z=y*sx+local.z*cx;
  return {x:b.x+x*cy+z*sy,y:b.y+h,z:b.z+z*cy-x*sy};
}
function pulseSocket(actor:ScraplineSimulation,part:ScraplinePart):Position {
  const m=scraplinePulseMount([part]),heading=scraplinePulseYaw(part),tip=.508*SCRAPLINE_PIP_SCALE;
  return fromLocal(actor,{x:m.x+Math.sin(heading)*tip,y:m.y+.333*SCRAPLINE_PIP_SCALE,z:m.z+Math.cos(heading)*tip});
}
function beginPulse(match:ScraplineLocalMatch,source:ScraplineLocalSide){
  const actor=source==='player'?match.player:match.bot;
  const mountCell=scraplinePulsePart(actor.blueprint);
  if(actor.coreDestroyed||!mountCell)return false;
  const from=pulseSocket(actor,mountCell);
  match.shots[source]={source,readyAt:match.tick+SCRAPLINE_PULSE_CHARGE_TICKS,
    launchedAt:null,travel:0,from,position:from,direction:{x:0,y:0,z:0},mountCell};
  return true;
}
type Arrival={source:ScraplineLocalSide;target?:ScraplinePart;from:Position;to:Position};
function advancePulse(match:ScraplineLocalMatch,shot:ScraplineProjectile):Arrival|undefined {
  const actor=shot.source==='player'?match.player:match.bot;
  const rival=shot.source==='player'?match.bot:match.player;
  if(shot.launchedAt===null){
    if(actor.coreDestroyed||!actor.blueprint.some(p=>p.kind==='pulse'&&p.x===shot.mountCell.x&&p.y===shot.mountCell.y&&p.z===shot.mountCell.z)){delete match.shots[shot.source];return;}
    shot.from=pulseSocket(actor,shot.mountCell);shot.position=shot.from;
    if(match.tick<shot.readyAt)return;
    const angle=actor.body.yaw+scraplinePulseYaw(shot.mountCell);
    // The local training mount shoots along the craft heading. The optics
    // are above the grid, so its visible bolt meets the same lower hit lane.
    shot.direction={x:Math.sin(angle),y:-.078,z:Math.cos(angle)};
    shot.launchedAt=match.tick;
  }
  const span=Math.min(BOLT_STEP,RANGE-shot.travel);
  const a=shot.position,d=shot.direction;
  let target:ScraplinePart|undefined,near=Infinity;
  // Sweep this tick only, against the rival's current component positions.
  // Check the leading face in the XZ lane so nearest overlapping parts block.
  for(const candidate of rival.blueprint){
    const p=scraplineMatchPartPosition(rival,candidate);
    const dx=p.x-a.x,dz=p.z-a.z;
    const along=dx*d.x+dz*d.z,lateral=dx*d.z-dz*d.x;
    if(Math.abs(lateral)>COMPONENT_HIT_WIDTH)continue;
    const half=Math.sqrt(COMPONENT_HIT_WIDTH**2-lateral*lateral);
    const contact=Math.max(0,along-half);
    if(along+half<0||contact>span||contact>=near||Math.abs(p.y-(a.y+d.y*contact))>.57)continue;
    target=candidate;near=contact;
  }
  const used=target?near:span;
  const to={x:a.x+d.x*used,y:a.y+d.y*used,z:a.z+d.z*used};
  shot.position=to;shot.travel+=used;
  if(target||shot.travel>=RANGE-1e-6){
    delete match.shots[shot.source];
    return {source:shot.source,target,from:shot.from,to};
  }
}
function resolveArrival(match:ScraplineLocalMatch,{source,target,from,to}:Arrival){
  const rival=source==='player'?match.bot:match.player;
  const hit=target&&damageScraplinePart(rival,target,source==='player'?48:38);
  const count=hit?hit.broken.length+hit.islands.reduce((sum,island)=>sum+island.length,0):0;
  if(source==='player')match.playerScore+=count;
  else match.botScore+=count;
  const event:ScraplineLocalPulse={source,tick:match.tick,from,to,
    kind:hit?.coreDestroyed?'core':count?'break':hit?'tag':'miss',target:target?.kind};
  match.pulses[source]=event;match.lastPulse=event;
}

/** Fixed-step local match. Once decided, the result and craft state are frozen. */
export function stepScraplineLocalMatch(match:ScraplineLocalMatch,input:ScraplineLocalInput,ticks=1):ScraplineLocalMatch{
  const count=Number.isFinite(ticks)?clamp(Math.trunc(ticks),0,600):0;
  for(let i=0;i<count&&!match.outcome;i++){
    match.tick++;
    match.remainingTicks=Math.max(0,match.durationTicks-match.tick);
    const cpu=botInput(match);
    stepScraplineSimulation(match.player,input);
    stepScraplineSimulation(match.bot,cpu);
    separate(match.player,match.bot);
    if(input.pulse&&match.tick>=match.playerReadyTick&&!match.shots.player){
      if(beginPulse(match,'player'))match.playerReadyTick=match.tick+SCRAPLINE_PULSE_COOLDOWN_TICKS;
    }
    if(cpu.pulse&&!match.shots.bot&&beginPulse(match,'bot'))match.botReadyTick=match.tick+BOT_COOLDOWN;
    // Observe both swept arrivals before modifying either craft.
    const arrival=SIDES.map(side=>match.shots[side]?advancePulse(match,match.shots[side]!):undefined);
    for(const impact of arrival)if(impact)resolveArrival(match,impact);
    if(match.bot.coreDestroyed||match.player.coreDestroyed){
      match.outcome=match.bot.coreDestroyed?(match.player.coreDestroyed?'draw':'player'):'bot';
    }else if(!match.remainingTicks){
      match.outcome=match.playerScore===match.botScore?'draw':match.playerScore>match.botScore?'player':'bot';
    }
  }
  return match;
}
