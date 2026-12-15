export type RegionId = 'ivesh' | 'deln' | 'marrowmere' | 'osk';
export type Building = 'terrace' | 'depot' | 'clinic' | 'workshop';
export type Treaty = 'market' | 'mutualAid';
export type Direction = 'buy' | 'sell';
export type PlayerAction =
  | { type: 'build'; building: Building }
  | { type: 'trade'; partner: RegionId; direction: Direction; quantity: number }
  | { type: 'offer'; partner: RegionId; treaty: Treaty }
  | { type: 'aid'; partner: RegionId }
  | { type: 'wait' | 'conserve' };
export type Result = 'running' | 'won' | 'lost';
export type Failure = 'civicCollapse' | 'insolvent' | 'deadline';
export type ActionError =
  | 'SCENARIO_COMPLETE' | 'INVALID_ACTION' | 'UNKNOWN_BUILDING' | 'CONSTRUCTION_BUSY' | 'ALREADY_BUILT'
  | 'INSUFFICIENT_FUNDS' | 'NOT_NEIGHBORS' | 'AID_COOLDOWN' | 'NO_SAFE_SURPLUS' | 'UNKNOWN_TREATY'
  | 'TREATY_ACTIVE' | 'MARKET_REQUIRED' | 'OFFER_DECLINED' | 'INVALID_TRADE' | 'SHIPMENT_LIMIT'
  | 'TRADE_FUNDS' | 'TRADE_STOCK' | 'CONSERVATION_ACTIVE';
export interface Region {
  id: RegionId;
  population: number;
  coin: number;
  grain: number;
  stability: number;
  harvest: number;
  aidStreak: number;
  buildings: Building[];
  project: { building: Building; remaining: number } | null;
  shortage: number;
  strain: number;
  conservation: number;
  lastHarvest: number;
  lastProvision: number;
  lastIncome: number;
}
export interface Relation {
  trust: number;
  market: boolean;
  mutualAid: boolean;
  lastGift: number;
}
export type Report =
  | { code: 'construction' | 'completed'; id: RegionId; amount: Building }
  | { code: 'accord'; id: RegionId; partner: RegionId; amount: Treaty }
  | { code: 'gift' | 'trade' | 'pactShipment'; id: RegionId; partner: RegionId; amount: number }
  | { code: 'shortage' | 'debt'; id: RegionId; amount: number }
  | { code: 'lost'; id: RegionId; amount: Failure }
  | { code: 'conservationStarted'; id: RegionId; amount: number }
  | { code: 'conservationEnded'|'won'; id: RegionId };
export interface Scenario {
  version: 1;
  scenario: 'common-ground';
  seed: number;
  month: number;
  result: Result;
  failure: Failure | null;
  regions: Record<RegionId, Region>;
  relations: Record<string, Relation>;
  report: Report[];
  log: PlayerAction[];
}
export interface Goals {
  population: boolean;
  stability: boolean;
  treasury: boolean;
  grain: boolean;
  infrastructure: boolean;
  aidPacts: boolean;
  aidPactCount: number;
  stableTurns: number;
}
export interface AtlasEntry {
  name: string;
  land: readonly (readonly [number, number])[];
  label: readonly [number, number];
  neighbors: readonly RegionId[];
}
export interface ScenarioView extends Omit<Scenario,'log'|'report'> {
  reports: Report[];
  atlas: typeof ATLAS;
  playerId: 'ivesh';
  remainingTurns: number;
  goals: Goals;
  nextHarvest: number | null;
  nextDemand: number | null;
  ordinaryDemand: number | null;
  playerGrainCapacity: number;
}
export interface ScenarioSave {
  version: 1;
  scenario: 'common-ground';
  seed: number;
  orders: PlayerAction[];
}
export const SCENARIO_VERSION: 1;
export const SCENARIO_ID: 'common-ground';
export const PLAYER_ID: 'ivesh';
export const TURN_LIMIT: 42;
export const ATLAS: Readonly<Record<RegionId,Readonly<AtlasEntry>>>;
export const BUILDINGS: Readonly<{
  [key in Building]: Readonly<{
    name: string; cost: number; turns: number; upkeep: number; description: string;
    harvest?: number; storage?: number; growth?: number; revenue?: number;
  }>;
}>;
export const TREATIES: Readonly<Record<Treaty,Readonly<{name: string; trust: number; description: string}>>>;
export const TRADE_RULES: Readonly<{unitPrice:number; freight:number; minimum:number; ordinaryMax:number; accordMax:number; depotMax:number; aidGrain:number; aidCoin:number; aidDelay:number}>;
export const CONSERVATION: Readonly<{cost:number;turns:number;grainReductionPercent:number}>;
export const VICTORY: Readonly<{population:number; stability:number; treasury:number; grain:number; stableTurns:number; aidPacts:number}>;
export function createScenario(options: { seed: number }): Scenario;
export function previewAction(state: Scenario, action: PlayerAction):
  {ok:true;trade?:{paid:number;earned:number;shipmentLimit:number}} | {ok:false;code:ActionError};
export function advanceScenario(state: Scenario, action?: PlayerAction):
  {ok:true;state:Scenario} | {ok:false;code:ActionError};
export function projectScenario(state: Scenario): ScenarioView;
export function saveScenario(state: Scenario): ScenarioSave;
export function loadScenario(save: unknown): Scenario;
