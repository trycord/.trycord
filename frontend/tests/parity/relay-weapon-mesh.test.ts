import { expect, it } from 'vitest';
import { relayEmitterPoint, weaponMesh } from '../../src/features/activities/relayWeaponMeshes';
import { taggerName, type Tagger } from '../../src/features/activities/relayModels';

const models=Object.keys(taggerName) as Tagger[];

it('builds bounded, original three-dimensional skins with distinct topology and profiles', () => {
  const frontProfiles = new Set(), topProfiles = new Set();
  for(const id of models){
    const mesh=weaponMesh(id), frost=weaponMesh(id,true);
    expect(weaponMesh(id)).toBe(mesh);
    expect(mesh.length).toBeGreaterThan(70);
    expect(mesh.length).toBeLessThan(id==='carbine'||id==='coil-lmg'||id==='forge-hmg'?560:430);
    expect(mesh.reduce((n,f)=>n+f.points.length-2,0),id).toBeLessThan(id==='carbine'||id==='coil-lmg'||id==='forge-hmg'?1_100:id==='arc-blade'||id==='ion-pistol'?800:740);
    const pts=mesh.flatMap(face=>face.points);
    const span=(axis:'x'|'y'|'z')=>Math.max(...pts.map(p=>p[axis]))-Math.min(...pts.map(p=>p[axis]));
    expect(span('x')).toBeGreaterThan(2); expect(span('x')).toBeLessThan(5);
    expect(span('z')).toBeGreaterThan(.42); expect(span('y')).toBeGreaterThan(id==='arc-blade'?.48:.68);
    expect(frost.map(face=>face.points)).toEqual(mesh.map(face=>face.points));
    expect(frost.map(face=>face.color)).not.toEqual(mesh.map(face=>face.color));
    expect(pts.every(p=>[p.x,p.y,p.z].every(Number.isFinite))).toBe(true);
    frontProfiles.add(pts.map(p=>[p.x,p.y]).join(';'));
    topProfiles.add(pts.map(p=>[p.x,p.z]).join(';'));
  }
  expect(frontProfiles.size).toBe(models.length);
  expect(topProfiles.size).toBe(models.length);
});

it('adds distinct paired accent panels without moving the first-person envelope', () => {
  const layouts = new Set<string>();
  for (const id of models) {
    const asset = weaponMesh(id);
    const accents = asset.filter(face => face.color === (id==='arc-blade'?'#e24b61':'#db6541'));
    expect(accents.some(face=>face.points.every(point=>point.z>0))).toBe(true);
    expect(accents.some(face=>face.points.every(point=>point.z<0))).toBe(true);
    expect(accents.length).toBeGreaterThanOrEqual(2);
    expect(accents.length % 2).toBe(0);
    layouts.add(accents.map(face => face.points.map(p => p.x.toFixed(3)).join(',')).join('|'));
    expect(Math.max(...asset.flatMap(face => face.points.map(p=>Math.abs(p.z))))).toBeLessThan(.48);
  }
  expect(layouts.size).toBe(models.length);
});

it('sets distinct solid optical faces at the tip of each mesh and anchors the emission there', () => {
  const tips=new Set<string>();
  for(const id of models){
    const e=relayEmitterPoint(id);
    const mesh=weaponMesh(id);
    const tip=mesh.find(face=>face.points.every(point=>point.x===e.x));
    expect(tip).toBeDefined();
    expect(tip!.points.length).toBeGreaterThanOrEqual(4);
    expect(tip!.points.length).toBeLessThanOrEqual(8);
    const [a,b,c]=tip!.points;
    const outward=(b!.y-a!.y)*(c!.z-a!.z)-(b!.z-a!.z)*(c!.y-a!.y);
    expect(outward).toBeGreaterThan(0);
    expect(e.z).toBe(0);
    expect(tip!.points.reduce((sum,p)=>sum+p.y,0)/tip!.points.length).toBeCloseTo(e.y);
    tips.add(tip!.points.map(({y,z})=>[y-e.y,z].map(v=>v.toFixed(3)).join(',')).join('|'));
  }
  expect(tips.size).toBe(models.length);
});
