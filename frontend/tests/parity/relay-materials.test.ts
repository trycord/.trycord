import { expect, it } from 'vitest';
import { makeRelayTiles, relayMaterial, relayTileLayers, relayTileSize } from '../../src/features/activities/relayMaterials';
import { arenaScene, newRound } from '../../src/features/activities/relayEngine';

it('builds reproducible, distinct pixel material layers within one small GPU texture',()=>{
  const pixels=makeRelayTiles(),layerBytes=relayTileSize**2*4;
  expect(pixels.byteLength).toBe(layerBytes*relayTileLayers);
  expect(pixels.byteLength).toBeLessThan(96*1024);
  expect(makeRelayTiles()).toEqual(pixels);
  const values=Object.values(relayMaterial).map(layer=>{
    const level=pixels.slice(layer*layerBytes,(layer+1)*layerBytes).filter((_,i)=>i%4===0);
    expect(new Set(level).size).toBeGreaterThan(8);
    expect(Math.max(...level)).toBeGreaterThan(152);
    expect(Math.min(...level)).toBeLessThan(105);
    return level.join(',');
  });
  expect(new Set(values).size).toBe(values.length);
});

it.each(['ember-yard','switchback','signal-ring','meridian-array'])('assigns textured floor and opaque walls to %s',id=>{
  const scene=arenaScene(newRound(id).arena!);
  expect(scene.some(f=>f.normal?.y===1&&f.points.every(p=>p.y===0)&&f.material)).toBe(true);
  expect(scene.some(f=>f.normal?.y===0&&f.material===relayMaterial.concrete)).toBe(true);
  expect(scene.some(f=>f.normal?.y===0&&f.material!==relayMaterial.concrete&&f.material)).toBe(true);
  expect(scene.some(f=>f.details?.some(d=>!d.material))).toBe(true);
});
