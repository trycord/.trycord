import { ActivityGraphicsSelect, useActivityGraphics } from './ActivityGraphics';
export { clientFixedScales as bridgeFixedScales, parseClientQuality as parseBridgeQuality } from './clientRenderQuality';
export type { ClientQuality as BridgeQuality } from './clientRenderQuality';

export const BridgeGraphicsSelect = ActivityGraphicsSelect;
export function useBridgeGraphics() {
  return useActivityGraphics('trycord.bridge.graphics.v1');
}
