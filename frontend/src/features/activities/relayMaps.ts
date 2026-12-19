import type { Relief } from '../../../../backend/src/services/voice/relay-motion.mjs';
import { relayFrostlineMap } from './relayFrostlineMap';
import { relayTerminalMap } from './relayTerminalMap';
import { relayFoundryMap } from './relayFoundryMap';
import maps from '../../../../backend/src/services/voice/relay-maps.json';

export type Arena = {
  id?: string;
  name?: string;
  accent?: string;
  surface?: string;
  width: number;
  height: number;
  relief?: Relief;
  walls: Array<{ x: number; y: number; w: number; h: number; kind?:string }>;
};
export const relayMaps = maps;
export const relayPracticeMaps = [...relayMaps, relayFoundryMap, relayTerminalMap, relayFrostlineMap];
export function isRelayLocalMap(id?:string) {
  return id===relayFoundryMap.id||id===relayTerminalMap.id||id===relayFrostlineMap.id;
}
export function relayLocalSpawn(id?:string) {
  return id===relayFrostlineMap.id?relayFrostlineMap.practiceSpawn:
    id===relayTerminalMap.id?relayTerminalMap.practiceSpawn:undefined;
}
export function localRelayTimer(id?:string) {
  return id===relayFrostlineMap.id?relayFrostlineMap.practiceSeconds:id===relayTerminalMap.id?relayTerminalMap.practiceSeconds:id===relayFoundryMap.id?90:undefined;
}
export function relayPracticeMap(id?:string) {
  return relayPracticeMaps.find(map=>map.id===id) ?? defaultRelayMap;
}
export const defaultRelayMap = maps[0]!;
// Backends without an arena catalogue predate the Array.
export const legacyRelayMapIds = ['ember-yard', 'switchback', 'signal-ring'] as const;
export function relayMap(id?: string) {
  return maps.find(map => map.id === id) ?? defaultRelayMap;
}
