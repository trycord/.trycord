import { expect, it } from 'vitest';
import { detailedOperative, operative, taggerSway, drawTagger } from '../../src/features/activities/relayModels';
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

it('bounds first-person locomotion, and reduced motion removes all rig sway and pulse animation', () => {
  const active = { timeMs: 180, move: 1, strafe: -1, turn: -1 };
  const sway = taggerSway(active);
  expect(sway.x).toBeCloseTo(6.9);
  expect(sway.y).toBeGreaterThan(0);
  expect(sway.roll).toBeGreaterThan(0);
  expect(taggerSway({ timeMs: 180, move: 100, strafe: -100, turn: -100 })).toEqual(sway);
  expect(taggerSway({ timeMs: NaN, move: Infinity })).toEqual({ x: 0, y: 0, roll: 0 });
  expect(taggerSway({ ...active, reducedMotion: true })).toEqual({ x: 0, y: 0, roll: 0 });

  const draw = (pulse: number, reducedMotion: boolean) => {
    const path: number[][] = [];
    const vertex = (x: number, y: number) => path.push([x, y]);
    const ctx = { beginPath() {}, closePath() {}, moveTo: vertex, lineTo: vertex, fill() {} } as unknown as CanvasRenderingContext2D;
    drawTagger(ctx, 640, 360, 'carbine', pulse, false, { ...active, reducedMotion });
    return path;
  };
  expect(draw(.25, true)).toEqual(draw(0, true));
  expect(draw(.25, false)).not.toEqual(draw(0, false));
});
