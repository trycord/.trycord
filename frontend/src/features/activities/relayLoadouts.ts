import loadoutTable from '../../../../backend/src/services/voice/relay-loadouts.json';
import type { Tagger } from './relayModels';

export const loadoutProfile=(type:Tagger|undefined)=>loadoutTable[type??'carbine'];

export const relayRangeLabel=(type:Tagger|undefined)=>(loadoutProfile(type).range*.025).toFixed(2)+' m';
// The maximum cadence comes from the same cooldown the simulation enforces.
export const shotsPerMinute=(cycleMs:number)=>Math.round(60000/cycleMs);
