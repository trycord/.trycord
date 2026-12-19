function smoothstep(low: number, high: number, value: number): number {
  const t = Math.max(0, Math.min(1, (value - low) / (high - low)));
  return t * t * (3 - 2 * t);
}

/** Two graded bypasses swing around the center without narrowing its clear lane. */
export function scraplineRedBasinBypassBlend(x: number, z: number): number {
  const curve = 4.9 + 6.4 * (1 - smoothstep(0, 13, Math.abs(z)));
  const lateral = 1 - smoothstep(.75, 2.8, Math.abs(Math.abs(x) - curve));
  return lateral * (1 - smoothstep(12, 16, Math.abs(z)));
}

/** Height in metres for both the rendered surface and the vehicle ground query. */
export function sampleScraplineRedBasin(x: number, z: number): number {
  const edge = smoothstep(3.4, 13.4, Math.abs(x));
  const dune = .85 + .48 * Math.sin(x * .43 + z * .127)
    + .32 * Math.cos(z * .45 - x * .21) + .16 * Math.sin(z * .68 + x * .73);
  const bypass = .71 + .08 * Math.cos(z * .23);
  return edge * (dune + (bypass - dune) * scraplineRedBasinBypassBlend(x, z));
}
