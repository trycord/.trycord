import loadoutTable from '../../../../backend/src/services/voice/relay-loadouts.json';
import type { Tagger } from './relayModels';

export type RelayLoadoutProfile={
  range:number;coneDegrees:number;cycleMs:number;damage:number;style:string;boltSpeed?:number;delivery?:'melee';
};
export type RelayLoadoutId=keyof typeof loadoutTable;
const profiles=loadoutTable as Record<RelayLoadoutId,RelayLoadoutProfile>;
export const loadoutProfile=(type:Tagger|RelayLoadoutId|undefined)=>{
  const id=type??'carbine';
  return Object.hasOwn(profiles,id)?profiles[id]:profiles.carbine;
};


export const relayRangeLabel=(type:Tagger|undefined)=>(loadoutProfile(type).range*.025).toFixed(2)+' m';
// The maximum cadence comes from the same cooldown the simulation enforces.
export const shotsPerMinute=(cycleMs:number)=>Math.round(60000/cycleMs);
