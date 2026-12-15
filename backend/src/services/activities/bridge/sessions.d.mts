import type {Ship, Station} from './simulation.mjs';

export type BridgeSession={
  id:string;
  scope:string;
  status:'lobby'|'playing'|'finished';
  hostId:string;
  version:number;
  serverTime:number;
  viewerId:string;
  nextSequence:number;
  memberIds:string[];
  seats:Record<Station,string|null>;
  ship:Ship;
};
export type BridgeFailure={ok:false;code:'not-found'|'capacity'|'not-lobby'|'host-only'|'finished'|'invalid-seat'|'not-playing'|'invalid-action'|'wrong-station'|'stale-action'|'rate-limit'|'unavailable'|'draining'};
export type BridgeResult={ok:true;session:BridgeSession}|BridgeFailure;
export type BridgeSessions={
  create(scope:string,actor:string,canAdmit?:()=>boolean):Promise<BridgeResult>;
  join(id:string,actor:string,canAdmit?:()=>boolean):Promise<BridgeResult>;
  discover(scope:string,actor:string):Promise<{ok:true;session:Pick<BridgeSession,'id'|'status'>|null}|BridgeFailure>;
  view(id:string,actor:string):Promise<BridgeResult>;
  assign(id:string,actor:string,station:Station,userId:string|null):Promise<BridgeResult>;
  start(id:string,actor:string,canAdmit?:()=>boolean):Promise<BridgeResult>;
  act(id:string,actor:string,input:unknown,sequence:number):Promise<BridgeResult>;
  leave(id:string,actor:string):{ok:true}|BridgeFailure;
  reconcile(filter?:{scope?:string;userId?:string}):Promise<number>;
  closeScope(scope:string):number;
  sweep():number;
};
export declare function createBridgeSessions(options:{
  now?:()=>number;
  canAccess:(scope:string,userId:string)=>boolean|Promise<boolean>;
  maxSessions?:number;
  maxPerScope?:number;
  maxPerUser?:number;
}):BridgeSessions;
