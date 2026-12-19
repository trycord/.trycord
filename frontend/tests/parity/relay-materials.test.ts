import { expect, it } from 'vitest';
import { makeRelaySurfaceRelief, makeRelayTiles, packRelayMaterials, relayMaterial, relayMaterialUploadBudget, relayReliefBytes, relayReliefSize, relayTileLayers, relayTileSize } from '../../src/features/activities/relayMaterials';
import { arenaScene, newRound } from '../../src/features/activities/relayEngine';

it('preserves the original distinct 128 px material texels within the existing GPU upload budget',()=>{
  const pixels=makeRelayTiles(),layerBytes=relayTileSize**2*4;
  expect(pixels.byteLength).toBe(layerBytes*relayTileLayers);
  const m=packRelayMaterials(pixels), b=relayMaterialUploadBudget;
  expect(m.shade.byteLength+m.oxideBits.byteLength+m.oxideCoverage.byteLength).toBe(b.baseBytes);
  expect(b.baseBytes).toBeLessThan(96*1024);
  expect(b.mipBytes).toBe(102398);
  expect(b.shadeLayers).toBe(4);
  expect(m.shade.byteLength).toBe(4*128*128);
  function closeOxide(layer:number,x:number,y:number){
    const mask=m.oxideBits[(layer*relayTileSize+y)*b.bitsWidth+(x>>3)]!;
    return ((mask>>(x&7))&1)*(layer===0?32:96);
  }
  let different=0,covered=0;
  for(let layer=0;layer<b.shadeLayers;layer++)for(let y=0;y<relayTileSize;y++)for(let x=0;x<relayTileSize;x++){
    const a=layer*relayTileSize**2+y*relayTileSize+x;
    const source=(a+relayTileSize**2)*4;
    if(m.shade[a]!==pixels[source])different++;
    if(layer<b.oxideLayers){
      const o=closeOxide(layer,x,y);
      if(o!==pixels[source+1])different++;
      if(!(x&1)&&!(y&1)){
        const avg=Math.round((o+closeOxide(layer,x+1,y)+closeOxide(layer,x,y+1)+closeOxide(layer,x+1,y+1))/4);
        const mip=(layer*b.oxideMipSize+(y>>1))*b.oxideMipSize+(x>>1);
        if(m.oxideCoverage[mip]!==avg)different++;
        if(avg)covered++;
      }
    }
  }
  expect(different).toBe(0);
  expect(covered).toBeGreaterThan(50);
  expect(makeRelayTiles()).toEqual(pixels);
  const values=Object.values(relayMaterial).filter(layer=>layer<relayTileLayers).map(layer=>{
    const level=pixels.slice(layer*layerBytes,(layer+1)*layerBytes).filter((_,i)=>i%4===0);
    expect(new Set(level).size).toBeGreaterThan(8);
    expect(Math.max(...level)).toBeGreaterThan(152);
    expect(Math.min(...level)).toBeLessThan(105);
    return level.join(',');
  });
  expect(new Set(values).size).toBe(values.length);
});

it('adds distinct relief without changing 128px shade detail or crossing the 96 KiB GPU base gate',()=>{
  const relief=makeRelaySurfaceRelief();
  expect(relief).toEqual(makeRelaySurfaceRelief());
  expect(relief.byteLength).toBe(relayReliefBytes.base);
  expect(relayMaterialUploadBudget.baseBytes+relief.byteLength+4).toBeLessThan(96*1024);
  const bytes=relayReliefSize**2;
  const levels=Array.from({length:4},(_,i)=>relief.slice(i*bytes,(i+1)*bytes));
  for(const band of levels)expect(new Set(band).size).toBeGreaterThan(16);
  expect(new Set(levels.map(v=>v.join(','))).size).toBe(4);
  expect([relayMaterial.ceramic,relayMaterial.rubber,relayMaterial.wetConcrete]).toEqual([5,6,7]);
});

it.each(['ember-yard','switchback','signal-ring','meridian-array'])('assigns textured floor and opaque walls to %s',id=>{
  const scene=arenaScene(newRound(id).arena!);
  expect(scene.some(f=>f.normal?.y===1&&f.points.every(p=>p.y===0)&&f.material)).toBe(true);
  expect(scene.some(f=>f.normal?.y===0&&f.material===relayMaterial.concrete)).toBe(true);
  expect(scene.some(f=>f.normal?.y===0&&f.material!==relayMaterial.concrete&&f.material)).toBe(true);
  expect(scene.some(f=>f.details?.some(d=>!d.material))).toBe(true);
});
