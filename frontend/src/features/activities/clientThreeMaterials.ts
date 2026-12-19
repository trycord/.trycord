import { NoColorSpace, SRGBColorSpace, type MeshStandardMaterial, type Texture } from 'three';
import { aetherMapSemantics } from './clientMaterialContract';

/** First common Three material binding. Callers still own leases and disposal;
 * this only attaches client-side, already-decoded texture objects. */
export type AetherThreeMaps=Readonly<{
  baseColor?:Texture; normal?:Texture; orm?:Texture; emissive?:Texture;
}>;
const roles=['baseColor','normal','orm','emissive'] as const;

export function bindAetherThreeMaps(material:MeshStandardMaterial,maps:AetherThreeMaps,{occlusion=false}={}){
  const semanticByTexture=new Map<Texture,(typeof aetherMapSemantics)[typeof roles[number]]>();
  for(const role of roles){
    const map=maps[role];if(!map)continue;
    const mode=aetherMapSemantics[role];
    const previous=semanticByTexture.get(map);
    if(previous&&previous!==mode)throw new TypeError('An Aether texture cannot be both color and linear data');
    semanticByTexture.set(map,mode);
  }
  for(const [texture,mode] of semanticByTexture){
    const expected=mode==='srgb'?SRGBColorSpace:NoColorSpace;
    if(texture.colorSpace!==expected){
      texture.colorSpace=expected;
      texture.needsUpdate=true;
    }
  }
  material.map=maps.baseColor??null;
  material.normalMap=maps.normal??null;
  material.roughnessMap=maps.orm??null;
  material.metalnessMap=maps.orm??null;
  // This is intentionally opt-in: the mesh must provide the intended AO UVs.
  material.aoMap=occlusion?maps.orm??null:null;
  material.emissiveMap=maps.emissive??null;
  material.needsUpdate=true;
}
