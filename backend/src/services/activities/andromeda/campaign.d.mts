import type { Galaxy, GalaxyLane, GalaxyOptions, GalaxySystem } from './galaxy.mjs';

export type ProductionItem = 'surveyor' | 'colonyVessel' | 'foundry';
export type Technology = 'surveyNetwork' | 'industrialEcology';
export type Order =
  | { type: 'produce'; item: ProductionItem }
  | { type: 'research'; technology: Technology }
  | { type: 'explore' | 'colonize'; systemId: number };
export type CampaignOptions = GalaxyOptions & { rivals?: number };
export type FactionId = 'player' | `rival-${number}`;
export type Job = { order: Order; finishesAt: number };
export type Queues = Record<'industry' | 'science' | 'mission' | 'survey', Job | null>;
export type Ships = Record<'surveyor' | 'colonyVessel', number>;
export type Outcome =
  | { kind: 'produced'; value: ProductionItem }
  | { kind: 'researched'; value: Technology }
  | { kind: 'explored' | 'colonized' | 'colonizationConflict'; value: number };
export type Notice = Outcome & { round: number };
export interface Faction {
  id: FactionId;
  home: number;
  alloy: number;
  science: number;
  ships: Ships;
  foundries: number;
  technology: Technology[];
  revealed: number[];
  jobs: Queues;
}
export interface CampaignState {
  version: 1;
  options: Required<CampaignOptions>;
  galaxy: Galaxy;
  adjacency: number[][];
  round: number;
  factions: Faction[];
  owners: (FactionId | null)[];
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
  factionId: FactionId;
  extent: number;
  alloy: number;
  science: number;
  foundries: number;
  technology: Technology[];
  ships: Ships;
  jobs: Queues;
  systems: VisibleSystem[];
  lanes: GalaxyLane[];
  messages: Notice[];
}
export interface CampaignSave {
  version: 1;
  galaxyVersion: 1;
  options: Required<CampaignOptions>;
  round: number;
  orders: { round: number; order: Order }[];
}
export type OrderError =
  | 'CAMPAIGN_COMPLETE' | 'INVALID_ORDER' | 'UNKNOWN_PRODUCTION' | 'UNKNOWN_TECHNOLOGY' | 'TECHNOLOGY_REQUIRED'
  | 'ALREADY_RESEARCHED' | 'INVALID_SYSTEM' | 'NOT_ON_FRONTIER' | 'NOT_COLONIZABLE'
  | 'SURVEY_IN_PROGRESS' | 'SYSTEM_OCCUPIED' | 'SHIP_REQUIRED' | 'QUEUE_BUSY' | 'INSUFFICIENT_RESOURCES' | 'TOO_LATE';
export type OrderResult = { ok: true; state: CampaignState } | { ok: false; code: OrderError };
type ResourceBundle = Readonly<{ alloy: number; science: number }>;
type Cost = ResourceBundle & Readonly<{ rounds: number }>;
export const CAMPAIGN_VERSION: 1;
export const CAMPAIGN_LIMITS: Readonly<{ maxRounds: number; maxRivals: number; maxBalance: number }>;
export const CAMPAIGN_RULES: Readonly<{
  production: Readonly<Record<ProductionItem, Cost & Readonly<{ technology?: Technology }>>>;
  technology: Readonly<Record<Technology, Cost & Readonly<{ requires?: Technology }>>>;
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
