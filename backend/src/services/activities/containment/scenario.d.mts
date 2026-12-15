export type Station = 'prism' | 'echo';
export type PrismAction = 'shade' | 'focus' | 'weave' | 'wait';
export type EchoAction = 'hush' | 'align' | 'listen' | 'wait';
export interface StationOrders { prism?: PrismAction; echo?: EchoAction }
export type ScenarioId = 'shattered-refrain' | 'quiet-crossing';
export interface ScenarioOptions { seed: number; staffed?: Station[]; scenario?: ScenarioId }
export type ContainmentPhase = 'balance' | 'weave' | 'hold';
export type ContainmentResult = 'running' | 'won' | 'lost';
export type Failure = 'fractured' | 'outOfRounds';
export type ErrorCode = 'SCENARIO_COMPLETE' | 'INVALID_STATION' | 'INVALID_ACTION';
export type Report =
  | { code: 'prism'; text: string; action: PrismAction; assistant: boolean }
  | { code: 'echo'; text: string; action: EchoAction; assistant: boolean }
  | { code: 'disturbance' | 'spill' | 'woven' | 'misweave' | 'fracture' | 'weaveUnlocked' | 'holdUnlocked' | 'won' | 'lost'; text: string };
export interface ScenarioState {
  version: 1;
  scenario: ScenarioId;
  seed: number;
  staffed: Station[];
  round: number;
  phase: ContainmentPhase;
  result: ContainmentResult;
  failure: Failure | null;
  glow: number;
  dissonance: number;
  lattice: number;
  fracture: number;
  streak: number;
  report: Report[];
  log: StationOrders[];
}
export interface ScenarioView extends Omit<ScenarioState, 'log'> {
  remainingRounds: number;
  forecast: { glow: number; dissonance: number } | null;
  goal: { measure: 'streak' | 'lattice'; current: number; target: number };
  balanceBand: { glowMin: number; glowMax: number; dissonanceMax: number; holdLatticeMin: number };
}
export interface ScenarioSave {
  version: 1;
  scenario: ScenarioId;
  seed: number;
  staffed: Station[];
  orders: StationOrders[];
}
export const SCENARIO_VERSION: 1;
export const SCENARIO_ID: 'shattered-refrain';
export const SCENARIO_CHOICES: Readonly<Record<ScenarioId, Readonly<{name: string; chamber: string; description: string}>>>;
export const ROUND_LIMIT: 40;
export const STATION_ACTIONS: Readonly<{ prism: readonly PrismAction[]; echo: readonly EchoAction[] }>;
export const ACTION_DESCRIPTIONS: Readonly<{ prism: Readonly<Record<PrismAction, string>>; echo: Readonly<Record<EchoAction, string>> }>;
export function createScenario(options: ScenarioOptions): ScenarioState;
export function advanceScenario(state: ScenarioState, submitted?: StationOrders):
  { ok: true; state: ScenarioState } | { ok: false; code: ErrorCode };
export function projectScenario(state: ScenarioState): ScenarioView;
export function saveScenario(state: ScenarioState): ScenarioSave;
export function loadScenario(save: unknown): ScenarioState;
