import { expect, it } from 'vitest';
import { relayViewModelRig } from '../../src/features/activities/relayViewModelRigs';
import { weaponMesh } from '../../src/features/activities/relayWeaponMeshes';
import { taggerName, type Tagger } from '../../src/features/activities/relayModels';

const models = Object.keys(taggerName) as Tagger[];

it('fits two finite articulated gloves without replacing or mutating the model or its team palette', () => {
  for (const id of models) {
    const raw = weaponMesh(id, false);
    const rig = relayViewModelRig(id, false), other = relayViewModelRig(id, true);
    expect(relayViewModelRig(id, false)).toBe(rig);
    expect(other).not.toBe(rig);
    expect(rig.mesh.slice(0, raw.length)).toEqual(raw);
    expect(rig.mesh.length - raw.length).toBe(400);
    expect(new Set(rig.mesh.slice(raw.length).map(face => face.color)).size).toBeGreaterThan(10);
    expect(other.mesh.slice(raw.length).map(face => face.color)).not.toEqual(rig.mesh.slice(raw.length).map(face => face.color));
    for (const item of rig.mesh.slice(raw.length)) {
      expect(item.points.length).toBeGreaterThanOrEqual(4);
      expect(item.points.every(v => Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z))).toBe(true);
    }
    const xEnd = Math.max(...raw.flatMap(face => face.points).map(p => p.x));
    expect(rig.emitter.x).toBeCloseTo(xEnd, 4);
  }
});

it('maintains distinct framing, poses and non-identical hand geometry for every item', () => {
  const rigs = models.map(id => relayViewModelRig(id, false));
  expect(new Set(rigs.map(r => [r.aim.yaw, r.aim.pitch].join())).size).toBe(models.length);
  expect(new Set(models.map((id, i) => JSON.stringify(rigs[i]!.mesh.slice(weaponMesh(id).length)))).size).toBe(models.length);
  for (const r of rigs) {
    expect(r.centerX).toBeGreaterThanOrEqual(.67);
    expect(r.centerX).toBeLessThanOrEqual(.79);
    expect(r.centerY).toBeGreaterThanOrEqual(.76);
    expect(r.centerY).toBeLessThanOrEqual(.87);
    expect(r.scale).toBeGreaterThanOrEqual(.25);
    expect(r.scale).toBeLessThanOrEqual(.35);
    expect(r.restRoll).toBeGreaterThan(-.55);
    expect(r.restRoll).toBeLessThan(-.30);
  }
});
