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
    const fallback=relayViewModelRig(id,false,'fallback');
    expect(fallback.mesh.length-raw.length).toBe(400);
    expect(fallback.mesh.slice(0,raw.length)).toEqual(raw);
    expect(fallback.emitter).toEqual(rig.emitter);
    expect(rig.mesh.length-raw.length).toBeGreaterThan(16_000);
    expect(rig.mesh.length-raw.length).toBeLessThan(18_000);
    expect(rig.mesh.reduce((n,f)=>n+f.points.length-2,0)).toBeLessThan(38_000);
    expect(new Set(fallback.mesh.slice(raw.length).map(face => face.color)).size).toBeGreaterThan(10);
    expect(new Set(rig.mesh.slice(raw.length).map(face => face.color)).size).toBeGreaterThanOrEqual(4);
    expect(rig.mesh.slice(raw.length).every(face=>face.vertexNormals?.length===face.points.length)).toBe(true);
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
  for (const [i,r] of rigs.entries()) {
    const blade=models[i]==='arc-blade';
    expect(r.centerX).toBeGreaterThanOrEqual(.67);
    expect(r.centerX).toBeLessThanOrEqual(.79);
    expect(r.centerY).toBeGreaterThanOrEqual(.67);
    expect(r.centerY).toBeLessThanOrEqual(.87);
    expect(r.scale).toBeGreaterThanOrEqual(.46);
    expect(r.scale).toBeLessThanOrEqual(blade?.68:.58);
    if(blade)expect(r.scale).toBeGreaterThanOrEqual(.60);
    expect(r.restRoll).toBeGreaterThanOrEqual(-.46);
    if(blade)expect(r.restRoll).toBeLessThan(-.06);
    else {
      expect(r.restRoll).toBeGreaterThan(.025);
      expect(r.restRoll).toBeLessThan(.065);
      expect(r.aim.pitch).toBeGreaterThan(-.045);
      expect(r.aim.pitch).toBeLessThan(0);
    }
  }
});
