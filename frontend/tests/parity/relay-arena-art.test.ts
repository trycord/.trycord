import { expect, it } from 'vitest';
import { relayMaps } from '../../src/features/activities/relayMaps';
import { arenaPaint } from '../../src/features/activities/relayArenaSets';

it('keeps bounded, distinct arena art without mutating authoritative map geometry', () => {
  const scale = 1 / 28;
  const before = JSON.stringify(relayMaps);
  const output = relayMaps.map(map => arenaPaint(map, scale));
  expect(JSON.stringify(relayMaps)).toBe(before);
  const signature = (index: number) => new Set(output[index]!.flatMap(face => [face.color, ...(face.details ?? []).map(detail => detail.color)]));
  for (const [index, color] of ['#66646c', '#819897', '#a49fd0'].entries()) {
    expect(signature(index).has(color)).toBe(true);
    expect(signature((index + 1) % 3).has(color)).toBe(false);
  }
  for (const faces of output) {
    expect(faces.length).toBeLessThan(1500);
    expect(faces.reduce((sum, face) => sum + (face.details?.length ?? 0), 0)).toBeLessThan(7300);
  }
});
