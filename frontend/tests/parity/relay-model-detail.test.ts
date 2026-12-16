import { expect, it } from 'vitest';
import { detailedOperative, operative, taggerSway, drawTagger } from '../../src/features/activities/relayModels';
import { renderSize } from '../../src/features/activities/RelayGraphics';

it('gives the close model more geometry, preserves its silhouette scale, and uses fewer pixels in Performance',()=>{
  const base=operative(0,0,0,0,false);
  const detailed=detailedOperative(0,0,0,0,false);
  const frost=detailedOperative(0,0,0,0,true);
  const height=(faces:typeof base)=>Math.max(...faces.flatMap(face=>face.points.map(point=>point.y)));
  expect(detailed.length).toBeGreaterThan(base.length);
  const triangles=(faces:typeof base)=>faces.reduce((total,face)=>total+face.points.length-2,0);
  expect(triangles(base)).toBeLessThan(550);
  expect(triangles(detailed)).toBeGreaterThan(3000);
  expect(triangles(detailed)).toBeLessThan(5500);
  expect(triangles(frost)).toBeLessThan(5500);
  expect(Math.abs(height(detailed)-height(base))).toBeLessThan(.08);
  expect(frost.map(face=>face.color)).not.toEqual(detailed.map(face=>face.color));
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

it('draws five distinct projected sport rigs with different Ember and Frost materials', () => {
  function draw(model: Parameters<typeof drawTagger>[3], frost = false, width = 270, height = 400) {
    const faces: { fill: string; coords: number[][] }[] = [];
    let coords: number[][] = [];
    const ctx = {
      fillStyle: '', beginPath() { coords = []; }, closePath() {},
      moveTo(x: number, y: number) { coords.push([x, y]); },
      lineTo(x: number, y: number) { coords.push([x, y]); },
      fill() { faces.push({ fill: ctx.fillStyle, coords }); },
    };
    drawTagger(ctx as unknown as CanvasRenderingContext2D, width, height, model, 0, frost);
    return faces;
  }

  const models = ['carbine', 'sidearm', 'compact', 'bullpup', 'scout'] as const;
  const silhouettes = new Set<number>();
  for (const model of models) {
    const ember = draw(model), frost = draw(model, true);
    expect(ember.length).toBeGreaterThanOrEqual(30);
    expect(ember.length).toBeLessThan(360);
    expect(new Set(ember.map(face => face.fill)).size).toBeGreaterThanOrEqual(8);
    expect(ember).not.toEqual(frost);
    expect(ember.map(face => face.coords)).toEqual(frost.map(face => face.coords));
    for (const face of ember) for (const [x, y] of face.coords) {
      expect(Number.isFinite(x) && Number.isFinite(y)).toBe(true);
      expect(x!).toBeGreaterThanOrEqual(0);
      expect(x!).toBeLessThanOrEqual(300); // Edge cropping hides the forearms during play.
      expect(y!).toBeGreaterThanOrEqual(0);
    }
    silhouettes.add(Math.min(...ember.flatMap(face => face.coords.map(([x]) => x!))));
  }
  expect(silhouettes.size).toBe(models.length);
});
