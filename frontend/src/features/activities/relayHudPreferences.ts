export type RelayHudPreferences = {
  scale: number;
  opacity: number;
  crosshair: 'cross' | 'dot' | 'ring';
  color: 'warm' | 'white' | 'mint';
};
export const HUD_KEY = 'trycord.relay.hud.v1';
export const DEFAULT_HUD: RelayHudPreferences = { scale: 100, opacity: 100, crosshair: 'cross', color: 'warm' };

function range(value: unknown, min: number, max: number, fallback: number) {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.max(min, Math.min(max, Math.round(value / 5) * 5)) : fallback;
}
export function normalizeRelayHud(input: unknown): RelayHudPreferences {
  const values = input && typeof input === 'object' ? input as Record<string, unknown> : {};
  return {
    scale: range(values.scale, 75, 125, DEFAULT_HUD.scale),
    opacity: range(values.opacity, 50, 100, DEFAULT_HUD.opacity),
    crosshair: values.crosshair === 'dot' || values.crosshair === 'ring' ? values.crosshair : 'cross',
    color: values.color === 'white' || values.color === 'mint' ? values.color : 'warm',
  };
}
export function readRelayHud(): RelayHudPreferences {
  try { return normalizeRelayHud(JSON.parse(localStorage.getItem(HUD_KEY) ?? 'null')); }
  catch { return { ...DEFAULT_HUD }; }
}
export function saveRelayHud(value: RelayHudPreferences): void {
  try { localStorage.setItem(HUD_KEY, JSON.stringify(normalizeRelayHud(value))); }
  catch { /* Continue with the in-memory settings if storage is unavailable. */ }
}
