import { expect, it, vi } from 'vitest';
import { Group, Mesh } from 'three';
import { makeAndromedaShipPreview } from '../../src/features/activities/andromedaShipPreview';

it('pools 3D pulse and beam visuals, distinguishes their look, and stops when idle', () => {
  const visual = makeAndromedaShipPreview();
  const layer = visual.scene.children.at(-1) as Group;
  const objects = [...layer.children];
  expect(visual.update(100)).toBe(false);
  expect(layer.visible).toBe(false);
  visual.play('pulse', 100, false);
  expect(visual.update(350)).toBe(true);
  const a = objects[1] as Mesh;
  expect(a.visible).toBe(true);
  const pulseLength = a.scale.y;
  visual.update(450);
  expect(a.scale.y).not.toBe(pulseLength);
  visual.play('beam', 450, false);
  expect(visual.update(600)).toBe(true);
  expect(a.scale.y).toBeGreaterThan(3);
  expect(layer.children).toEqual(objects);
  expect(visual.update(2250)).toBe(false);
  expect(layer.visible).toBe(false);
  const dispose = vi.spyOn(a.geometry, 'dispose');
  visual.dispose();
  expect(dispose).toHaveBeenCalledTimes(1);
  expect(visual.scene.children).toHaveLength(0);
});

it('keeps reduced-motion fire stationary and clears it on leaving the view', () => {
  const visual = makeAndromedaShipPreview();
  const layer = visual.scene.children.at(-1) as Group;
  visual.play('pulse', 100, true);
  visual.update(120);
  const a = layer.children[1]!;
  expect(a.visible).toBe(true);
  const p = a.position.clone();
  visual.update(700);
  expect(a.position.equals(p)).toBe(true);
  visual.stop();
  expect(visual.update(701)).toBe(false);
  expect(layer.visible).toBe(false);
  visual.dispose();
});
