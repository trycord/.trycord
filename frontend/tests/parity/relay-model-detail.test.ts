import { expect, it } from 'vitest';
import { detailedOperative, operative } from '../../src/features/activities/relayModels';
import { renderSize } from '../../src/features/activities/RelayGraphics';

it('gives the close model more geometry, preserves its silhouette scale, and uses fewer pixels in Performance',()=>{
  const base=operative(0,0,0,0,false,.6);
  const detailed=detailedOperative(0,0,0,0,false,.6);
  const frost=detailedOperative(0,0,0,0,true,.6);
  const height=(faces:typeof base)=>Math.max(...faces.flatMap(face=>face.points.map(point=>point.y)));
  expect(detailed.length).toBeGreaterThan(base.length);
  expect(detailed.length).toBeLessThan(400);
  expect(Math.abs(height(detailed)-height(base))).toBeLessThan(.08);
  expect(frost.length).not.toEqual(detailed.length);
  expect(renderSize('balanced').width).toBe(640);
  expect(renderSize('performance').width).toBe(480);
});
