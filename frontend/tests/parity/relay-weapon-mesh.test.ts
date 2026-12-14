import { expect, it } from 'vitest';
import { weaponMesh } from '../../src/features/activities/relayWeaponMeshes';
import { taggerName, type Tagger } from '../../src/features/activities/relayModels';

it('builds bounded, original three-dimensional skins with distinct topology and profiles', () => {
  const frontProfiles = new Set(), topProfiles = new Set();
  for(const id of Object.keys(taggerName) as Tagger[]){
    const mesh=weaponMesh(id), frost=weaponMesh(id,true);
    expect(weaponMesh(id)).toBe(mesh);
    expect(mesh.length).toBeGreaterThan(70);
    expect(mesh.length).toBeLessThan(230);
    const pts=mesh.flatMap(face=>face.points);
    const span=(axis:'x'|'y'|'z')=>Math.max(...pts.map(p=>p[axis]))-Math.min(...pts.map(p=>p[axis]));
    expect(span('x')).toBeGreaterThan(2); expect(span('x')).toBeLessThan(5);
    expect(span('z')).toBeGreaterThan(.42); expect(span('y')).toBeGreaterThan(.68);
    expect(frost.map(face=>face.points)).toEqual(mesh.map(face=>face.points));
    expect(frost.map(face=>face.color)).not.toEqual(mesh.map(face=>face.color));
    expect(pts.every(p=>[p.x,p.y,p.z].every(Number.isFinite))).toBe(true);
    frontProfiles.add(pts.map(p=>[p.x,p.y]).join(';'));
    topProfiles.add(pts.map(p=>[p.x,p.z]).join(';'));
  }
  expect(frontProfiles.size).toBe(5);
  expect(topProfiles.size).toBe(5);
});
