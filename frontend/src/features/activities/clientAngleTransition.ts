export type CameraAngles = { yaw: number; pitch: number };
const tau = Math.PI * 2;
export const shortestAetherArc = (delta: number) => ((delta + Math.PI) % tau + tau) % tau - Math.PI;

// Presentation only. Callers own camera position and decide how to render
// and interrupt this transition. No timers or keyboard handling live here.
export function createClientAngleTransition(from: CameraAngles, target: CameraAngles, durationMs: number) {
  const end = { ...target };
  const origin = { ...from };
  const arc = shortestAetherArc(end.yaw - origin.yaw);
  const duration = Number.isFinite(durationMs) && (arc !== 0 || origin.pitch !== end.pitch) ? Math.max(0, durationMs) : 0;
  let elapsed = 0;
  return {
    step(spacingMs: number | null): { angles: CameraAngles; complete: boolean } {
      if (spacingMs !== null && Number.isFinite(spacingMs)) elapsed += Math.max(0, spacingMs);
      if (elapsed >= duration) return { angles: end, complete: true };
      const progress = elapsed / duration, eased = 1 - (1 - progress) ** 3;
      return {
        angles: { yaw: origin.yaw + arc * eased, pitch: origin.pitch + (end.pitch - origin.pitch) * eased },
        complete: false,
      };
    },
  };
}
