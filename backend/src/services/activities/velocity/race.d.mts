export type CarId = 'cinder' | 'finch' | 'vector';
export type TrackId = 'meridian-loop' | 'breakwater-run';
export type DriverId = 'player' | `rival-${number}`;
export type RacePhase = 'racing' | 'finished';
export interface RaceOptions { car?: CarId; laps?: number; rivals?: number; track?: TrackId }
export interface RaceInput { throttle?: number; steer?: number; brake?: number; recover?: boolean }
export interface CarSetup {
  name: string;
  maxSpeed: number;
  drive: number;
  brake: number;
  grip: number;
  turn: number;
}
export interface TrackGate {
  id: number;
  name: string;
  x: number;
  z: number;
  tangentX: number;
  tangentZ: number;
}
export interface TrackSegment {
  from: number;
  to: number;
  dx: number;
  dz: number;
  length: number;
  offset: number;
}
export interface Track {
  id: TrackId;
  name: string;
  halfWidth: number;
  length: number;
  gates: readonly Readonly<TrackGate>[];
  segments: readonly Readonly<TrackSegment>[];
}
export interface Driver {
  id: DriverId;
  car: CarId;
  ai: boolean;
  x: number;
  z: number;
  heading: number;
  velocityX: number;
  velocityZ: number;
  speed: number;
  laps: number;
  nextGate: number;
  passedGates: number;
  finishTick: number | null;
  finishRank: number | null;
  offTrack: boolean;
  offTrackTicks: number;
  recoveries: number;
  lastRecovery: number;
}
export interface Standing extends Driver {
  progress: number;
  rank: number;
  speedMmPerSecond: number;
  finishMs: number | null;
  didNotFinish: boolean;
}
export interface RaceNotice {
  type: 'checkpoint' | 'lap' | 'finish' | 'manualRecovery' | 'runOffRecovery';
  carId: DriverId;
  tick: number;
  laps: number;
  nextGate: number;
}
export interface RaceState {
  version: 1;
  track: TrackId;
  targetLaps: number;
  tick: number;
  cars: Driver[];
  phase: RacePhase;
  notices: RaceNotice[];
}
export interface RaceView {
  version: 1;
  track: Readonly<Track>;
  phase: RacePhase;
  elapsedMs: number;
  targetLaps: number;
  standings: Standing[];
  notices: RaceNotice[];
}
export const RACE_VERSION: 1;
export const TICK_MS: 50;
export const RACE_LIMITS: Readonly<{ maxLaps: number; maxRivals: number; maxTicks: number; runOffTicks: number; resetCooldownTicks: number }>;
export const CARS: Readonly<Record<CarId, Readonly<CarSetup>>>;
export const TRACKS: Readonly<Record<TrackId, Readonly<Track>>>;
export function createRace(options?: RaceOptions): RaceState;
export function advanceRace(state: RaceState, input?: RaceInput):
  { ok: true; state: RaceState } | { ok: false; code: 'RACE_COMPLETE' | 'INVALID_INPUT' };
export function projectRace(state: RaceState): RaceView;
