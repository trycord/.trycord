export const RELAY_DEFENSE: Readonly<{width:number;height:number;waves:number;beaconHp:number;playerHp:number;tickMs:number;limitMs:number;waveCount:number;beacon:{x:number;y:number};chargeRadius:number}>;
type Actor = {id:string;x:number;y:number;hp:number;maxHp:number};
import type {RelayBolt} from "../../voice/relay-projectiles.mjs";
export type {RelayBolt};
export type RelayDefenseSnapshot = {
 tick:number;elapsedMs:number;self:{id:string;nextInputSequence:number};phase:'active'|'finished';outcome:'held'|'lost'|null;wave:number;waves:number;width:number;height:number;
 beaconIntegrity:number;beacon:Omit<Actor,'id'>;players:Array<Actor & {name:string;connected:boolean;downUntil:number}>;drones:Array<Actor & {kind:string}>;bolts:Array<RelayBolt & {ownerId:string}>;
};
