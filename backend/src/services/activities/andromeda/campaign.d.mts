import type { Galaxy, GalaxyLane, GalaxyOptions, GalaxySystem } from './galaxy.mjs';

export type ProductionItem = 'surveyor' | 'colonyVessel' | 'foundry';
export type District = 'agriculture'|'housing'|'industry'|'research';
export type Technology = 'surveyNetwork' | 'industrialEcology';
export type Order =
  | { type: 'produce'; item: ProductionItem }
  | {type:'constructMiningStation';systemId:number;depositId:string;shipId:'constructor-1'}
  | {type:'setMiningStationEnabled';systemId:number;enabled:boolean}
  | { type:'buildMiningStation';systemId:number }
  | { type:'buildDistrict';district:District;systemId:number }
  | { type: 'research'; technology: Technology }
  | { type: 'explore' | 'colonize'; systemId: number };
export type CampaignOptions = GalaxyOptions & { rivals?: number; ruleset?:'classic'|'colonies';expandedEconomy?:boolean;orbitalMining?:boolean;endgameYear?:number;victoryYear?:number };
export type FactionId = 'player' | `rival-${number}`;
export type Job = { order: Order; finishesAt: number };
export type Queues = Record<'industry' | 'science' | 'mission' | 'survey', Job | null>;
export type Ships = Record<'surveyor' | 'colonyVessel', number>;
export type Outcome =
  | { kind: 'produced'; value: ProductionItem }
  | { kind: 'miningStationBuilt'; value:number }
  | { kind: 'districtBuilt'; value:number }
  | { kind: 'researched'; value: Technology }
  | { kind: 'explored' | 'colonized' | 'colonizationConflict'; value: number };
export type Notice = Outcome & { round: number };
export interface Faction {
  id: FactionId;
  home: number;
  alloy: number;
  science: number;
  energy: number;
  minerals: number;
  ships: Ships;
  foundries: number;
  technology: Technology[];
  revealed: number[];
  jobs: Queues;
}
export interface CampaignState {
  version: 6;
  options: Required<CampaignOptions>;
  galaxy: Galaxy;
  adjacency: number[][];
  round: number;
  dayOfMonth: number;
  factions: Faction[];
  owners: (FactionId | null)[];
  miningStations:boolean[];
  miningStationEnabled:boolean[];
  constructionShip:{id:'constructor-1';systemId:number;assignment:{systemId:number;depositId:string;route:number[];departedAt:number;arrivesAt:number;finishesAt:number}|null}|null;
  development: ({home:boolean;population:number;growth:number;districts:Record<District,number>}|null)[];
  messages: (Notice & { factionId: FactionId })[];
  playerLog: { round: number; order: Order }[];
}
export type VisibleSystem = GalaxySystem & (
  | { visibility: 'frontier' | 'charted' }
  | { visibility: 'observed'; owner: FactionId | null }
);
export interface CampaignView {
  round: number;
  complete: boolean;
  miningStations: {systemId:number;minerals:number;energy:number;online:boolean;enabled:boolean;depositId:string|null}[];
  orbitalMining:boolean;
  miningDeposits:{id:string;systemId:number;minerals:number}[];
  constructionShip:{id:'constructor-1';systemId:number;assignment:{systemId:number;depositId:string;phase:'travel'|'build';startedAt:number;arrivesAt:number;finishesAt:number}|null}|null;
  colonies: {systemId:number;population:number;food:number;foodDemand:number;foodBalance:number;housing:number;jobs:number;workforce:number;
    alloy:number;science:number;energy:number;minerals:number;districtCount:number;districts:Record<District,number>}[];
  result: {reason:'victoryYear'|'simulationLimit';standings:{factionId:FactionId;score:number}[];winner:FactionId|null}|null;
  income: { alloy: number; science: number; energy: number; minerals: number };
  expandedEconomy: boolean;
  factionId: FactionId;
  extent: number;
  alloy: number;
  science: number;
  energy: number;
  minerals: number;
  foundries: number;
  technology: Technology[];
  ships: Ships;
  jobs: Queues;
  systems: VisibleSystem[];
  lanes: GalaxyLane[];
  messages: Notice[];
}
export interface CampaignSave {
  version: 6;
  galaxyVersion: 1;
  options: Required<CampaignOptions>;
  round: number;
  dayOfMonth: number;
  orders: { round: number; order: Order }[];
}
export type OrderError =
  | 'CONSTRUCTION_SHIP_REQUIRED'|'DEPOSIT_REQUIRED'|'CONSTRUCTION_ROUTE_REQUIRED'|'MINING_STATION_REQUIRED'|'STATION_POWER_CHANGED'
  | 'MINING_UNAVAILABLE'|'MINING_STATION_EXISTS'
  | 'UNKNOWN_DISTRICT'|'COLONY_REQUIRED'|'DISTRICT_LIMIT'
  | 'CAMPAIGN_COMPLETE' | 'INVALID_ORDER' | 'UNKNOWN_PRODUCTION' | 'UNKNOWN_TECHNOLOGY' | 'TECHNOLOGY_REQUIRED'
  | 'ALREADY_RESEARCHED' | 'INVALID_SYSTEM' | 'NOT_ON_FRONTIER' | 'NOT_COLONIZABLE'
  | 'SURVEY_IN_PROGRESS' | 'SYSTEM_OCCUPIED' | 'SHIP_REQUIRED' | 'QUEUE_BUSY' | 'INSUFFICIENT_RESOURCES' | 'TOO_LATE';
export type OrderResult = { ok: true; state: CampaignState } | { ok: false; code: OrderError };
type ResourceBundle = Readonly<{ alloy: number; science: number; energy?:number; minerals?:number }>;
type Cost = ResourceBundle & Readonly<{ rounds: number }>;
export const CAMPAIGN_VERSION: 6;
export const CAMPAIGN_CALENDAR: Readonly<{ startYear: number; midgameYear: number; lateGameYear:number;defaultVictoryYear:number;monthsPerYear: 12; daysPerMonth: 30 }>;
export function campaignDate(state: CampaignState): { year: number; month: number; day: number; era: 'early' | 'midgame' | 'late' };
export function advanceCampaignDay(state: CampaignState): CampaignState;
export const CAMPAIGN_LIMITS: Readonly<{ maxRounds: number; maxVictoryYear:number; maxRivals: number; maxBalance: number }>;
export const CAMPAIGN_RULES: Readonly<{
  production: Readonly<Record<ProductionItem, Cost & Readonly<{ technology?: Technology }>>>;
  technology: Readonly<Record<Technology, Cost & Readonly<{ requires?: Technology }>>>;
  districts:Readonly<Record<District,Cost & Readonly<{technology?:Technology}>>>;
  districtLimit:number;
  miningStation: Readonly<{alloy:number;science:number;energy:number;minerals:number;rounds:number;output:number;upkeep:number}>;
  exploration: Cost;
  colonization: Cost;
  income: Readonly<Record<'colony' | 'foundry', ResourceBundle>>;
}>;
export function createCampaign(options: CampaignOptions): CampaignState;
export function submitOrder(state: CampaignState, command: Order): OrderResult;
export function advanceCampaign(state: CampaignState): CampaignState;
export function projectCampaign(state: CampaignState, factionId?: FactionId): CampaignView;
export function saveCampaign(state: CampaignState): CampaignSave;
export function loadCampaign(save: unknown): CampaignState;
