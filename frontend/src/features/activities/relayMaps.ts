import type { Relief } from '../../../../backend/src/services/voice/relay-motion.mjs';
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
export const defaultRelayMap = maps[0]!;
export function relayMap(id?: string) {
  return maps.find(map => map.id === id) ?? defaultRelayMap;
}
