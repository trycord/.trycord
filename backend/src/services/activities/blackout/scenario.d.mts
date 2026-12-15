export type RoomId = 'dock'|'rotunda'|'locker'|'dynamo'|'stacks'|'cloister'|'gallery'|'catwalk'|'antechamber'|'lens'|'service';
export type Companion = 'none'|'spotter'|'technician';
export type ThreatMode = 'patrol'|'investigate'|'search'|'pursue';
export type Objective = 'spindle'|'power'|'index'|'lens'|'extraction';
export type RulesVersion=1|2;
export type Result = 'running'|'won'|'lost';
export type Failure = 'overwhelmed'|'deadline';
export type BlockingCode = 'POWER_REQUIRED'|'SEAL_REQUIRED'|'LIFT_LOCKED';
export type ActionError =
  | 'SCENARIO_COMPLETE'|'INVALID_ACTION'|'UNKNOWN_ROOM'|'NOT_ADJACENT'|BlockingCode
  | 'NOTHING_TO_USE'|'SPINDLE_REQUIRED'|'LAMP_EMPTY'|'NO_COVER'|'NOT_HIDING'|'NO_DECOY'|'NO_DAMPENER';
export type Action =
  | {type:'move'|'decoy';room:RoomId}
  | {type:'interact'|'lamp'|'hide'|'stand'|'wait'|'dampen'};
export interface Room {
  name:string;
  x:number;
  y:number;
  cover:boolean;
  lit:boolean;
  noisy?:boolean;
}
export interface Link {
  from:RoomId;
  to:RoomId;
  lock?:'power'|'seal'|'core';
}
export interface Threat {
  room:RoomId;
  mode:ThreatMode;
  target:RoomId;
  patrol:number;
  patience:number;
  cooldown:number;
}
export interface Report {
  code:'moved'|'lamp'|'hidden'|'wait'|'decoy'|'spindle'|'power'|'seal'|'core'|'recharged'|'settled'|'won'|'contact'|'technician'|'dark'|'lost'|'dampener'|'dampened'|'dampenerFaded'|'stood'|'spindleWarning'|'spindleHum'|'spindleMuffled'|'alcoveRest'|'alcoveHeld';
  text:string;
  room?:RoomId;
}
export interface Scenario {
  version:RulesVersion;
  scenario:'nightglass';
  seed:number;
  turn:number;
  result:Result;
  failure:Failure|null;
  player:RoomId;
  visited:RoomId[];
  power:boolean;
  humFrom:number|null;
  humThrough:number|null;
  alcoveUsed:boolean;
  alcoveThrough:number|null;
  seal:boolean;
  core:boolean;
  spindle:boolean;
  reserveTaken:boolean;
  lamp:boolean;
  charge:number;
  decoys:number;
  dampenerCharges:number;
  dampener:{room:RoomId;expires:number}|null;
  strain:number;
  relief:number;
  hiding:boolean;
  companion:Companion;
  companionPack:number;
  threat:Threat;
  report:Report[];
  log:Action[];
}
export type ThreatCue =
  | {kind:'sighted';room:RoomId;mode:ThreatMode}
  | {kind:'spotter';room:RoomId}
  | {kind:'nearby'};
export interface ScenarioView extends Omit<Scenario,'threat'|'log'|'dampener'|'humFrom'|'humThrough'|'alcoveThrough'> {
  rooms:(Room&{id:RoomId;visited:boolean})[];
  exits:{room:RoomId;blocked:BlockingCode|null}[];
  dampener:{room:RoomId;remainingTurns:number}|null;
  objective:Objective;
  threatCue:ThreatCue|null;
  remainingTurns:number;
  spindleHum:{phase:'primed'|'sounding';pulsesRemaining:number;muffled:boolean}|null;
  alcoveBreather:number;
  interaction:{label:string;blocked:'SPINDLE_REQUIRED'|'POWER_REQUIRED'|null}|null;
}
export interface ScenarioSave {
  version:RulesVersion;
  scenario:'nightglass';
  seed:number;
  companion:Companion;
  orders:Action[];
}
export const SCENARIO_VERSION:2;
export const SPINDLE_HUM:Readonly<{pulses:number;strength:number}>;
export const ALCOVE:Readonly<{relief:number;safeTurns:number}>;
export const SCENARIO_ID:'nightglass';
export const TURN_LIMIT:48;
export const STRAIN_LIMIT:9;
export const LAMP_CAPACITY:6;
export const DAMPENER:Readonly<{turns:number;reduction:number}>;
export const CREW_ROLES:readonly Companion[];
export const ROOMS:Readonly<Record<RoomId,Readonly<Room>>>;
export const LINKS:readonly Readonly<Link>[];
export function createScenario(options:{seed:number;companion?:Companion;version?:RulesVersion}):Scenario;
export function previewAction(state:Scenario,action:Action):{ok:true}|{ok:false;code:ActionError};
export function advanceScenario(state:Scenario,action:Action):{ok:true;state:Scenario}|{ok:false;code:ActionError};
export function projectScenario(state:Scenario):ScenarioView;
export function saveScenario(state:Scenario):ScenarioSave;
export function loadScenario(save:unknown):Scenario;
