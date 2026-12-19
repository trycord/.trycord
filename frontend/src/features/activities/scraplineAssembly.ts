import { SCRAPLINE_ROTATION_COUNT,scraplineOrientationValid } from './scraplineOrientation';

export type ScraplineKind='core'|'cube'|'wedge'|'beam'|'wheel'|'track'|'hover'|'wing'|'thruster'|'battery'|'armor'|'pulse';
export type ScraplinePoint={x:number;y:number;z:number};
export type ScraplinePart=ScraplinePoint & {kind:ScraplineKind;rotation:number;paint:number};
export type ScraplineBlueprint=readonly ScraplinePart[];
export type ScraplineEdit=ScraplinePoint & {part:ScraplinePart|null};
export type ScraplineHit=ScraplinePoint & {damage:number};
export type ScraplineHealth=Readonly<Record<string,number>>;
export type ScraplineDamage={
  blueprint:ScraplineBlueprint;health:ScraplineHealth;broken:ScraplineBlueprint;
  islands:readonly ScraplineBlueprint[];coreDestroyed:boolean;
};

export const SCRAPLINE_MAX_PARTS=1024;
export const SCRAPLINE_LIMITS={x:[-32,32],y:[-16,32],z:[-32,32],paint:[0,7],rotation:[0,SCRAPLINE_ROTATION_COUNT-1]} as const;
export const SCRAPLINE_PART_LIMIT=SCRAPLINE_MAX_PARTS;
export const SCRAPLINE_BOUNDS={
  minX:SCRAPLINE_LIMITS.x[0],maxX:SCRAPLINE_LIMITS.x[1],
  minY:SCRAPLINE_LIMITS.y[0],maxY:SCRAPLINE_LIMITS.y[1],
  minZ:SCRAPLINE_LIMITS.z[0],maxZ:SCRAPLINE_LIMITS.z[1],
} as const;
const MAX_BLUEPRINT_TEXT=116_000;
const LIMIT_EDITS=SCRAPLINE_MAX_PARTS*2;
const axes=['x','y','z'] as const;
const fields=['x','y','z','kind','rotation','paint'] as const;
const coreCell='0:0:0';
const boundedArray=(value:unknown,max:number):boolean=>Array.isArray(value)&&value.length<=max;

// Every shape currently occupies one cell; wedge/beam affect appearance and
// stats, not subcell collision. Mass and inertia are in normalized game units.
export type ScraplineMaterial='alloy'|'composite'|'rubber'|'ceramic'|'electronics';
type PartRule={label:string;mass:number;draw:number;supply:number;health:number;
  cost:number;capacity:number;material:ScraplineMaterial;occupiedCells:number};
export const scraplineParts={
  core:{label:'Core',mass:8,draw:0,supply:2,health:150,cost:0,capacity:0,material:'electronics',occupiedCells:1},
  cube:{label:'Cube',mass:2,draw:0,supply:0,health:48,cost:4,capacity:4,material:'alloy',occupiedCells:1},
  wedge:{label:'Wedge',mass:1.55,draw:0,supply:0,health:40,cost:5,capacity:5,material:'alloy',occupiedCells:1},
  beam:{label:'Beam',mass:1.3,draw:0,supply:0,health:34,cost:3,capacity:3,material:'alloy',occupiedCells:1},
  wheel:{label:'Wheel',mass:3,draw:1,supply:0,health:45,cost:36,capacity:24,material:'rubber',occupiedCells:1},
  track:{label:'Track',mass:4.8,draw:2,supply:0,health:75,cost:63,capacity:40,material:'alloy',occupiedCells:1},
  hover:{label:'Hover pod',mass:2.55,draw:2,supply:0,health:34,cost:66,capacity:44,material:'electronics',occupiedCells:1},
  wing:{label:'Aerofoil',mass:1.75,draw:0,supply:0,health:31,cost:54,capacity:34,material:'composite',occupiedCells:1},
  thruster:{label:'Impulse thruster',mass:2.55,draw:2,supply:0,health:37,cost:72,capacity:52,material:'alloy',occupiedCells:1},
  battery:{label:'Battery',mass:3.75,draw:0,supply:4,health:50,cost:44,capacity:28,material:'electronics',occupiedCells:1},
  pulse:{label:'PIP-2 pulse repeater',mass:2.1,draw:1,supply:0,health:38,cost:52,capacity:34,material:'electronics',occupiedCells:1},
  armor:{label:'Armor',mass:4.5,draw:0,supply:0,health:88,cost:13,capacity:9,material:'composite',occupiedCells:1},
} as const satisfies Record<ScraplineKind,PartRule>;

export const SCRAPLINE_CAPACITY_TIERS=[750,1500,2000,5000,10000] as const;
export type ScraplineCapacityTier=typeof SCRAPLINE_CAPACITY_TIERS[number];
/** Engineering budget is independent of parsing/edit cell-count limits. */
export function scraplineEngineeringCapacity(tier:unknown=750):ScraplineCapacityTier {
  return SCRAPLINE_CAPACITY_TIERS.find(value=>value===tier)??750;
}

export const scraplineCellKey=(x:number,y:number,z:number)=>x+':'+y+':'+z;

const coordinate=(n:unknown,range:readonly [number,number]):n is number=>
  typeof n==='number'&&Number.isInteger(n)&&n>=range[0]&&n<=range[1];
function isPoint(value:unknown):value is ScraplinePoint {
  if(typeof value!=='object'||!value||Array.isArray(value))return false;
  const point=value as Record<string,unknown>;
  return axes.every(axis=>coordinate(point[axis],SCRAPLINE_LIMITS[axis]));
}
function isPart(value:unknown):value is ScraplinePart{
  if(!isPoint(value))return false;
  const part=value as unknown as Record<string,unknown>;
  return Object.keys(part).length===fields.length&&fields.every(key=>Object.hasOwn(part,key))&&
    typeof part.kind==='string'&&Object.hasOwn(scraplineParts,part.kind)&&
    scraplineOrientationValid(part.rotation)&&coordinate(part.paint,SCRAPLINE_LIMITS.paint);
}
function partKey({x,y,z}:ScraplinePoint){return scraplineCellKey(x,y,z);}
function copyPart({x,y,z,kind,rotation,paint}:ScraplinePart):ScraplinePart{
  return {x:x||0,y:y||0,z:z||0,kind,rotation:rotation||0,paint:paint||0};
}
function order(a:ScraplinePoint,b:ScraplinePoint){return a.x-b.x||a.y-b.y||a.z-b.z;}
function blueprintOf(parts:Iterable<ScraplinePart>):ScraplineBlueprint{
  return Array.from(parts,copyPart).sort(order);
}
function toMap(build:unknown){
  if(!Array.isArray(build)||build.length<1||build.length>SCRAPLINE_MAX_PARTS)return null;
  const map=new Map<string,ScraplinePart>();
  for(const part of build){
    if(!isPart(part))return null;
    const key=partKey(part);
    if(map.has(key)||(part.kind==='core')!==(key===coreCell))return null;
    map.set(key,part);
  }
  return map.has(coreCell)?map:null;
}
function adjacent({x,y,z}:ScraplinePoint){
  return [scraplineCellKey(x-1,y,z),scraplineCellKey(x+1,y,z),scraplineCellKey(x,y-1,z),
    scraplineCellKey(x,y+1,z),scraplineCellKey(x,y,z-1),scraplineCellKey(x,y,z+1)];
}
function island(map:ReadonlyMap<string,ScraplinePart>, start:string){
  const found=new Set<string>();
  if(!map.has(start))return found;
  const queue=[start];found.add(start);
  for(let i=0;i<queue.length;i++)for(const key of adjacent(map.get(queue[i]!)!)){
    if(!map.has(key)||found.has(key))continue;
    found.add(key);queue.push(key);
  }
  return found;
}

export function newScraplineBlueprint():ScraplineBlueprint{
  return [{x:0,y:0,z:0,kind:'core',rotation:0,paint:0}];
}
export function normalizeScraplineBlueprint(build:unknown):ScraplineBlueprint|null{
  const parts=toMap(build);
  if(!parts||island(parts,coreCell).size!==parts.size)return null;
  return blueprintOf(parts.values());
}

/** Validate the final edited structure, not intermediate deletes/additions. */
export function changeScraplineBlueprint(build:ScraplineBlueprint,edits:readonly ScraplineEdit[]):ScraplineBlueprint|null{
  const map=toMap(build);
  if(!map||island(map,coreCell).size!==map.size||!boundedArray(edits,LIMIT_EDITS))return null;
  const visited=new Set<string>();
  for(const edit of edits){
    if(!isPoint(edit)||!Object.hasOwn(edit,'part'))return null;
    const key=partKey(edit);
    if(visited.has(key))return null;
    visited.add(key);
    if(edit.part===null){
      if(key===coreCell)return null;
      map.delete(key);
    }else{
      const part=edit.part;
      if(!isPart(part)||partKey(part)!==key||(part.kind==='core')!==(key===coreCell))return null;
      map.set(key,part);
    }
  }
  return map.size<=SCRAPLINE_MAX_PARTS&&island(map,coreCell).size===map.size?blueprintOf(map.values()):null;
}

export function inspectScraplineBlueprint(build:ScraplineBlueprint){
  const map=toMap(build),connected=!!map&&island(map,coreCell).size===map.size;
  const parts=map?blueprintOf(map.values()):[];
  let mass=0,powerDraw=0,powerSupply=0,wheels=0,tracks=0,hover=0,wings=0,thrusters=0,pulses=0,cost=0,capacity=0,occupiedCells=0;
  const centerOfMass={x:0,y:0,z:0};
  const bounds={min:{x:0,y:0,z:0},max:{x:0,y:0,z:0}};
  for(const part of parts){
    const rule=scraplineParts[part.kind];
    powerDraw+=rule.draw;powerSupply+=rule.supply;mass+=rule.mass;
    cost+=rule.cost;capacity+=rule.capacity;occupiedCells+=rule.occupiedCells;
    if(part.kind==='wheel')wheels++;if(part.kind==='track')tracks++;if(part.kind==='hover')hover++;if(part.kind==='wing')wings++;if(part.kind==='thruster')thrusters++;if(part.kind==='pulse'&&part.rotation<4)pulses++;
    for(const axis of axes){
      centerOfMass[axis]+=part[axis]*rule.mass;
      bounds.min[axis]=Math.min(bounds.min[axis],part[axis]);
      bounds.max[axis]=Math.max(bounds.max[axis],part[axis]);
    }
  }
  if(mass)for(const axis of axes)centerOfMass[axis]/=mass;
  const inertia={x:0,y:0,z:0};
  for(const part of parts){
    const m=scraplineParts[part.kind].mass;
    const dx=part.x-centerOfMass.x,dy=part.y-centerOfMass.y,dz=part.z-centerOfMass.z;
    // Parallel-axis theorem, approximating each occupied cell as a unit cube.
    inertia.x+=m*(1/6+dy*dy+dz*dz);
    inertia.y+=m*(1/6+dx*dx+dz*dz);
    inertia.z+=m*(1/6+dx*dx+dy*dy);
  }
  const dimensions={x:0,y:0,z:0};
  if(parts.length)for(const axis of axes)dimensions[axis]=bounds.max[axis]-bounds.min[axis]+1;
  const ready=connected&&wheels+tracks+hover>=2&&!wings&&!thrusters&&powerDraw<=powerSupply;
  const flightReady=connected&&thrusters>0&&wings>=2&&powerDraw<=powerSupply;
  return {mass,centerOfMass,inertia,bounds,dimensions,powerDraw,powerSupply,wheels,tracks,hover,wings,thrusters,pulses,cost,capacity,occupiedCells,connected,
    ready,flightReady,combatReady:ready&&pulses>0};
}

export function serializeScraplineBlueprint(build:ScraplineBlueprint):string|null{
  const parts=normalizeScraplineBlueprint(build);
  return parts?JSON.stringify({version:1,parts}):null;
}
export function parseScraplineBlueprint(text:unknown):ScraplineBlueprint|null{
  if(typeof text!=='string'||text.length<1||text.length>MAX_BLUEPRINT_TEXT)return null;
  try{
    const archive:unknown=JSON.parse(text);
    if(!archive||typeof archive!=='object'||Array.isArray(archive)||Object.keys(archive).length!==2||
      !Object.hasOwn(archive,'version')||!Object.hasOwn(archive,'parts'))return null;
    const row=archive as {version:unknown;parts:unknown};
    return row.version===1?normalizeScraplineBlueprint(row.parts):null;
  }catch{return null;}
}

/** Damage is applied simultaneously. Lethally struck cells are broken; each
 * other component split off from the core is returned as a detached island.
 * Previous health belongs to this exact assembly instance, never the saved
 * editable blueprint. Combat callers must not carry health across rebuilds. */
export function damageScraplineAssembly(build:ScraplineBlueprint,hits:readonly ScraplineHit[],previous?:ScraplineHealth):ScraplineDamage|null{
  const map=toMap(build);
  if(!map||island(map,coreCell).size!==map.size||!boundedArray(hits,SCRAPLINE_MAX_PARTS))return null;
  const amounts=new Map<string,number>();
  for(const hit of hits){
    if(!isPoint(hit)||typeof hit.damage!=='number'||!Number.isFinite(hit.damage)||hit.damage<=0||hit.damage>1_000_000)return null;
    const key=partKey(hit);
    if(map.has(key))amounts.set(key,(amounts.get(key)??0)+hit.damage);
  }
  const remaining=new Map<string,number>(),broken:ScraplinePart[]=[];
  for(const [key,part] of map){
    const full=scraplineParts[part.kind].health;
    const saved=previous&&Object.hasOwn(previous,key)?previous[key]:undefined;
    if(saved!==undefined&&(typeof saved!=='number'||!Number.isFinite(saved)||saved<=0||saved>full))return null;
    const value=(saved??full)-(amounts.get(key)??0);
    if(value<=0){map.delete(key);broken.push(part);}
    else remaining.set(key,value);
  }
  const kept=island(map,coreCell);
  const health:Record<string,number>=Object.create(null);
  const stillAttached=blueprintOf(Array.from(kept,key=>map.get(key)!));
  for(const part of stillAttached){const key=partKey(part);health[key]=remaining.get(key)!;map.delete(key);}
  const islands:ScraplineBlueprint[]=[];
  for(const part of blueprintOf(map.values())){
    const key=partKey(part);
    if(!map.has(key))continue;
    const component=island(map,key);
    islands.push(blueprintOf(Array.from(component,cell=>map.get(cell)!)));
    for(const cell of component)map.delete(cell);
  }
  return {blueprint:stillAttached,health,broken:blueprintOf(broken),islands,coreDestroyed:!kept.size};
}
