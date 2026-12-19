import {describe,expect,it} from 'vitest';
import {MeshStandardMaterial,Texture,NoColorSpace,SRGBColorSpace} from 'three';
import {bindAetherThreeMaps} from '../../src/features/activities/clientThreeMaterials';

describe('Aether Three material adapter',()=>{
  it('uses one data texture for ORM and binds AO only at opted-in surfaces',()=>{
    const material=new MeshStandardMaterial(),maps={baseColor:new Texture(),normal:new Texture(),orm:new Texture(),emissive:new Texture()};
    bindAetherThreeMaps(material,maps);
    expect(material.map).toBe(maps.baseColor);
    expect(material.emissiveMap).toBe(maps.emissive);
    expect(material.roughnessMap).toBe(maps.orm);
    expect(material.metalnessMap).toBe(maps.orm);
    expect(material.aoMap).toBeNull();
    expect(maps.baseColor.colorSpace).toBe(SRGBColorSpace);
    expect(maps.emissive.colorSpace).toBe(SRGBColorSpace);
    expect(maps.normal.colorSpace).toBe(NoColorSpace);
    expect(maps.orm.colorSpace).toBe(NoColorSpace);
    bindAetherThreeMaps(material,maps,{occlusion:true});
    expect(material.aoMap).toBe(maps.orm);
    bindAetherThreeMaps(material,{});
    expect([material.map,material.normalMap,material.aoMap,material.roughnessMap,material.metalnessMap,material.emissiveMap]).toEqual(Array(6).fill(null));
  });
  it('rejects color/data aliasing before touching the destination',()=>{
    const material=new MeshStandardMaterial(),shared=new Texture();
    expect(()=>bindAetherThreeMaps(material,{baseColor:shared,normal:shared})).toThrow('both color and linear');
    expect(material.map).toBeNull();
    expect(shared.colorSpace).toBe(NoColorSpace);
  });
});
