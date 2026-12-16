// Adapt to sustained observed frame spacing, not claimed GPU execution time.
// Long gaps and idle frames are not representative render workload.
const scales = [.50, .58, .66, .76, .86, 1] as const;
const initial = 3;

export function createClientRenderQuality() {
  let index = initial, slow = 0, fast = 0;
  function interrupt() { slow = 0; fast = 0; }
  return {
    get scale() { return scales[index]!; },
    interrupt,
    sample(spacingMs: number | null) {
      if (spacingMs === null || !Number.isFinite(spacingMs) || spacingMs <= 0 || spacingMs > 100) {
        interrupt();
      } else if (spacingMs >= 29) {
        fast = 0;
        if (++slow >= 12) { index = Math.max(0, index - 1); interrupt(); }
      } else if (spacingMs <= 19) {
        slow = 0;
        if (++fast >= 120) { index = Math.min(scales.length - 1, index + 1); interrupt(); }
      } else {
        interrupt();
      }
      return scales[index]!;
    },
  };
}

export const clientFixedScales = { potato: .44, low: .58, medium: .76, high: 1, ultra: 1.28 } as const;
export type ClientQuality = keyof typeof clientFixedScales | 'adaptive';
export function parseClientQuality(value: unknown): ClientQuality {
  if (value === 'adaptive') return value;
  return typeof value === 'string' && Object.hasOwn(clientFixedScales, value)
    ? value as keyof typeof clientFixedScales : 'medium';
}

/** Scale from the activity's old framebuffer at Medium, without touching simulation. */
export function createActivityRenderBudget() {
  let governor = createClientRenderQuality(), previous: ClientQuality | undefined, wasActive = false;
  function interrupt() { wasActive = false; governor.interrupt(); }
  return {
    interrupt,
    factor(quality: ClientQuality, spacingMs: number | null, active: boolean) {
      if (quality !== previous) {
        previous = quality;
        governor = createClientRenderQuality();
        wasActive = false;
      }
      const scale = quality === 'adaptive'
        ? governor.sample(active && wasActive ? spacingMs : null)
        : clientFixedScales[quality];
      wasActive = active;
      return scale / clientFixedScales.medium;
    },
  };
}
