import {describe,expect,it,vi} from 'vitest';
import {MeshStandardMaterial,SRGBColorSpace,NoColorSpace} from 'three';
import {bakeScraplineSurface,applyScraplineSurfaceMaterials} from '../../src/features/activities/scraplineSurfaceLibrary';
import {scraplineFactoryRig} from '../../src/features/activities/scraplineFactoryRig';
import {inspectScraplineBlueprint} from '../../src/features/activities/scraplineAssembly';

describe('Scrapline original materials and launch bay rig',()=>{
  it('uses a legal, powered vehicle assembled from ordinary parts',()=>{
    const s=inspectScraplineBlueprint(scraplineFactoryRig);
    expect(s.connected).toBe(true);
    expect(s.wheels).toBe(4);
    expect(s.powerSupply).toBeGreaterThanOrEqual(s.powerDraw);
    expect(scraplineFactoryRig.length).toBeGreaterThan(20);
  });
  it('produces deterministic, differentiated color, packed response and tangent detail',()=>{
    const paint=bakeScraplineSurface('paint',64),rail=bakeScraplineSurface('rail',64),rubber=bakeScraplineSurface('rubber',64);
    expect(bakeScraplineSurface('paint',64)).toEqual(paint);
    expect(paint.color).not.toEqual(rail.color);
    for(const result of [paint,rail,rubber]){
      expect(result.normal.length).toBe(64*64*4);
      expect(new Set(result.normal.filter((_,i)=>i%4===0)).size).toBeGreaterThan(8);
      expect(result.normal.every((x,i)=>i%4!==2||x>223)).toBe(true);
    }
    const avg=(b:Uint8Array,c:number)=>b.filter((_,i)=>i%4===c).reduce((a,v)=>a+v,0)/4096;
    expect(avg(rail.packed,2)).toBeGreaterThan(avg(paint.packed,2)+100);
    expect(avg(rubber.packed,1)).toBeGreaterThan(avg(rail.packed,1)+45);
  });
  it('shares each texture across simultaneous views, with correct color space and disposal',()=>{
    const instance=()=>({paint:new MeshStandardMaterial(),rail:new MeshStandardMaterial(),rubber:new MeshStandardMaterial()});
    const a=instance(),b=instance(),releaseA=applyScraplineSurfaceMaterials(a),releaseB=applyScraplineSurfaceMaterials(b);
    expect(a.paint.map).toBe(b.paint.map);
    expect(a.paint.map!.colorSpace).toBe(SRGBColorSpace);
    expect(a.paint.roughnessMap!.colorSpace).toBe(NoColorSpace);
    expect(a.paint.roughnessMap).toBe(a.paint.metalnessMap);
    expect(a.paint.normalMap!.generateMipmaps).toBe(true);
    const disposed=vi.fn();
    a.paint.map!.addEventListener('dispose',disposed);
    releaseA();releaseA();
    expect(disposed).not.toHaveBeenCalled();
    releaseB();
    expect(disposed).toHaveBeenCalledTimes(1);
    Object.values(a).concat(Object.values(b)).forEach(m=>m.dispose());
  });
});
