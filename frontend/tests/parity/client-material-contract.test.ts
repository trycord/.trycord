import { describe, expect, it } from 'vitest';
import {
  aetherOrmChannels, estimateAetherRgba8Bytes, planAetherMaterial, verifyAetherMapHeader,
  type AetherMapVariant, type AetherRasterMaterial,
} from '../../src/features/activities/clientMaterialContract';

const MiB=1024**2;
const texture=(name:string,width:number,height=width):AetherMapVariant=>({
  mime:'image/png',path:'surfaces/'+name+'.png',maxBytes:Math.ceil(width*height/4),width,height,
});
const tiered=(name:string)=>({sourceEdge:8192,variants:{
  performance:texture(name+'-512',512),standard:texture(name+'-2048',2048),cinematic:texture(name+'-4096',4096),
}});
const metal:AetherRasterMaterial={id:'aether.metal.powder-coated',baseColor:0x9caabb,roughness:.7,metalness:.18,
  maps:{baseColor:tiered('coating'),orm:tiered('orm'),normal:tiered('normal'),height:tiered('height'),
    emissive:{variants:{performance:texture('glow',32)}}},features:['weather','decals']};
const roomy={maxRgba8Bytes:512*MiB,maxDownloadBytes:256*MiB};

describe('Aether cross-game PBR map declarations',()=>{
  it('distinguishes sRGB color from linear data and preserves independent ORM channels',()=>{
    const result=planAetherMaterial(metal,'ultra',roomy);
    expect(result.maps.map(m=>[m.role,m.colorSpace])).toEqual([
      ['baseColor','srgb'],['emissive','srgb'],['normal','linear'],['orm','linear'],
    ]);
    expect(aetherOrmChannels).toEqual({r:'occlusion',g:'roughness',b:'metalness'});
    expect(result.unsupported).toEqual(['weather','decals','parallax']);
    expect(planAetherMaterial(metal,'medium',{...roomy,support:new Set(['parallax'])}).maps.map(m=>m.role)).toContain('height');
  });

  it('selects downward variants and returns scalar fallback when GPU or byte budget cannot fit',()=>{
    expect(planAetherMaterial(metal,'ultra',{...roomy,maxRgba8Bytes:20*MiB}).tier).toBe('performance');
    expect(planAetherMaterial(metal,'ultra',{...roomy,maxDownloadBytes:0})).toMatchObject({
      tier:null,budgetFallback:true,maps:[],baseColor:metal.baseColor,roughness:metal.roughness,metalness:metal.metalness,
    });
    expect(planAetherMaterial(metal,'adaptive',roomy)).toMatchObject({requestedTier:'standard',tier:'standard'});
    expect(planAetherMaterial(metal,'low',roomy).maps.every(m=>m.width<=1024)).toBe(true);
    expect(planAetherMaterial(metal,'ultra',roomy).maps.find(m=>m.role==='emissive')?.width).toBe(32);
  });

  it('counts exact RGBA8 mip levels including odd dimensions',()=>{
    expect(estimateAetherRgba8Bytes(4,2)).toBe((8+2+1)*4);
    expect(estimateAetherRgba8Bytes(3,5)).toBe((15+2+1)*4);
    expect(estimateAetherRgba8Bytes(1024,512,false)).toBe(2*MiB);
    expect(()=>estimateAetherRgba8Bytes(8192,8192)).toThrow('runtime texture dimensions');
  });

  it('rejects invalid factors and author-only texture sizes as runtime maps',()=>{
    expect(()=>planAetherMaterial({...metal,roughness:1.04},'medium',roomy)).toThrow('material factors');
    const invalid={variants:{performance:texture('low',512),cinematic:texture('author',8192)}};
    expect(()=>planAetherMaterial({...metal,maps:{baseColor:invalid}},'ultra',roomy)).toThrow('cinematic texture declaration');
  });

  it('uses shared pre-decode PNG header validation and independent byte ceilings',()=>{
    const shape=texture('header',32,16);
    const png=new Uint8Array(33);
    png.set([137,80,78,71,13,10,26,10,0,0,0,13,73,72,68,82]);
    const d=new DataView(png.buffer);d.setUint32(16,32);d.setUint32(20,16);
    expect(()=>verifyAetherMapHeader(png,shape)).not.toThrow();
    expect(()=>verifyAetherMapHeader(png,{...shape,width:64})).toThrow('did not match');
    expect(()=>verifyAetherMapHeader(png,{...shape,maxBytes:32})).toThrow('byte budget');
  });
});
