import { expect, test } from 'vitest';
import { createClientRenderQuality } from '../../src/features/activities/clientRenderQuality';

test('adaptive resolution steps down quickly, recovers slowly and stays bounded', () => {
  const quality = createClientRenderQuality();
  const frames = (n: number, ms: number) => { for (let i=0;i<n;i++) quality.sample(ms); };
  expect(quality.scale).toBe(.76);
  frames(11, 33); expect(quality.scale).toBe(.76);
  frames(1, 33); expect(quality.scale).toBe(.66);
  frames(119, 17); expect(quality.scale).toBe(.66);
  frames(1, 17); expect(quality.scale).toBe(.76);
  frames(300, 50); expect(quality.scale).toBe(.50);
  frames(900, 16); expect(quality.scale).toBe(1);
});

test('idle, invalid timing and short spikes never carry into the next continuous run', () => {
  const quality = createClientRenderQuality();
  const spikes = () => { for (let i=0;i<11;i++) quality.sample(33); };
  for (const gap of [null, 1000, 0, Infinity, NaN, 23]) { spikes(); quality.sample(gap); }
  spikes(); quality.interrupt(); quality.sample(33);
  expect(quality.scale).toBe(.76);
});
