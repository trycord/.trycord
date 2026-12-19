import type { AssetSpec } from './clientAssets';
import type { ClientQuality } from './clientRenderQuality';
import { clientTextureDimensions } from './clientTextureDimensions';

/** A metadata contract, not a loader, material compiler, or renderer. */
export const aetherMapSemantics = {
  baseColor:'srgb', emissive:'srgb',
  normal:'linear', detailNormal:'linear', orm:'linear', height:'linear',
  clearCoat:'linear', clearCoatNormal:'linear', anisotropy:'linear',
  subsurface:'linear', transmission:'linear', thickness:'linear', layerMask:'linear',
} as const;
export type AetherMapRole = keyof typeof aetherMapSemantics;
export const aetherOrmChannels = { r:'occlusion',g:'roughness',b:'metalness' } as const;
export const aetherMaterialFeatures = [
  'detailNormal','parallax','clearCoat','anisotropy','subsurface','transmission','layers','decals','terrainBlend','weather',
] as const;
export type AetherMaterialFeature = typeof aetherMaterialFeatures[number];
const roles=Object.keys(aetherMapSemantics) as AetherMapRole[];
const gated:Partial<Record<AetherMapRole,AetherMaterialFeature>>={
  detailNormal:'detailNormal',height:'parallax',clearCoat:'clearCoat',clearCoatNormal:'clearCoat',anisotropy:'anisotropy',
  subsurface:'subsurface',transmission:'transmission',thickness:'transmission',layerMask:'layers',
};

const qualityTiers=['performance','standard','cinematic'] as const;
type Tier=typeof qualityTiers[number];
const edgeLimit:Record<Tier,number>={performance:1024,standard:2048,cinematic:4096};
type Channels='image/png'|'image/jpeg'|'image/webp';
export type AetherMapVariant=AssetSpec & Readonly<{
  width:number;height:number;mime:Channels;
  /** False only for a pixel-art or UI use case that intentionally takes no mips. */
  mips?:boolean;
}>;
export type AetherTextureDeclaration=Readonly<{
  /** Authoring metadata only: 8192 source art does not authorize an 8192 upload. */
  sourceEdge?:number;
  variants:Readonly<Partial<Record<Tier,AetherMapVariant>> & {performance:AetherMapVariant}>;
}>;
export type AetherRasterMaterial=Readonly<{
  id:string;baseColor:number;roughness:number;metalness:number;
  emissive?:number;emissiveGain?:number;
  maps?:Readonly<Partial<Record<AetherMapRole,AetherTextureDeclaration>>>;
  features?:readonly AetherMaterialFeature[];
}>;
type MapPlan=Readonly<AetherMapVariant & {role:AetherMapRole;colorSpace:'srgb'|'linear';rgba8Bytes:number}>;
type Limits=Readonly<{
  /** GPU allocation estimate budget for one planned material. */
  maxRgba8Bytes:number;
  maxDownloadBytes:number;
  /** Supported since the adapter's last successful per-feature test, not a request list. */
  support?:ReadonlySet<AetherMaterialFeature>;
}>;
const MiB=1024**2;
const roleTier=(quality:ClientQuality):Tier=>quality==='potato'||quality==='low'?'performance':
  quality==='ultra'?'cinematic':'standard';
function integer(value:number,min:number,max:number){return Number.isSafeInteger(value)&&value>=min&&value<=max;}
function factor(value:number){return Number.isFinite(value)&&value>=0&&value<=1;}
const rgb=(value:number)=>integer(value,0,0xffffff);

export function estimateAetherRgba8Bytes(width:number,height:number,mips=true){
  if(!integer(width,1,4096)||!integer(height,1,4096))throw new RangeError('Invalid Aether runtime texture dimensions');
  let bytes=width*height*4;
  if(mips)while(width>1||height>1){width=Math.max(1,width>>1);height=Math.max(1,height>>1);bytes+=width*height*4;}
  return bytes;
}

function checkVariant(spec:AetherMapVariant,tier:Tier){
  if(!integer(spec.width,1,edgeLimit[tier])||!integer(spec.height,1,edgeLimit[tier])
    ||!integer(spec.maxBytes,1,32*MiB)||!['image/png','image/jpeg','image/webp'].includes(spec.mime)
    ||typeof spec.path!=='string'||!spec.path.length||(spec.mips!==undefined&&typeof spec.mips!=='boolean')){
    throw new TypeError('Invalid Aether '+tier+' texture declaration');
  }
  // URL and same-origin validation remain solely the established byte loader's job.
}

/** Compare a real bounded file header to the declared dimensions before decode.
 * Calls the same parser as the rigged GLB path; does not validate image contents.
 */
export function verifyAetherMapHeader(bytes:Uint8Array,variant:AetherMapVariant){
  if(bytes.byteLength<1||bytes.byteLength>variant.maxBytes)throw new RangeError('Aether map exceeds its byte budget');
  const actual=clientTextureDimensions(bytes,variant.mime);
  if(!actual||actual[0]!==variant.width||actual[1]!==variant.height)throw new RangeError('Aether map dimensions did not match declaration');
}

/** Bounded data planning for adapters. Returns channel semantics and allocation
 * estimates only; no promise of texture loading, upload, or shader support.
 */
export function planAetherMaterial(material:AetherRasterMaterial,quality:ClientQuality,limits:Limits){
  if(!/^aether\.[a-z][a-z0-9-]*(\.[a-z][a-z0-9-]*)+$/.test(material.id)
    ||!rgb(material.baseColor)||!factor(material.roughness)||!factor(material.metalness)
    ||material.emissive!==undefined&&!rgb(material.emissive)
    ||material.emissiveGain!==undefined&&(!Number.isFinite(material.emissiveGain)||material.emissiveGain<0||material.emissiveGain>4)){
    throw new TypeError('Invalid Aether raster material factors');
  }
  if(!integer(limits.maxRgba8Bytes,0,512*MiB)||!integer(limits.maxDownloadBytes,0,256*MiB)){
    throw new RangeError('Invalid Aether material budget');
  }
  for(const name of Object.keys(material.maps??{}))if(!Object.hasOwn(aetherMapSemantics,name)){
    throw new TypeError('Unknown Aether map role: '+name);
  }
  const inferred=new Set(material.features??[]);
  for(const name of inferred)if(!aetherMaterialFeatures.includes(name))throw new TypeError('Unknown Aether material feature: '+name);
  for(const role of roles){
    const map=material.maps?.[role];
    if(!map)continue;
    if(!map.variants.performance||(map.sourceEdge!==undefined&&!integer(map.sourceEdge,1,8192))){
      throw new TypeError('Aether textures require a bounded performance fallback');
    }
    const feature=gated[role];
    if(feature)inferred.add(feature);
    for(const tier of qualityTiers){const spec=map.variants[tier];if(spec)checkVariant(spec,tier);}
  }
  const unsupported=[...inferred].filter(key=>!limits.support?.has(key));
  const channels=roles.filter(role=>{
    const gate=gated[role];return material.maps?.[role]&&(!gate||!unsupported.includes(gate));
  });
  const base={
    id:material.id,baseColor:material.baseColor,roughness:material.roughness,metalness:material.metalness,
    emissive:material.emissive??0,emissiveGain:material.emissiveGain??0,
    unsupported,requestedTier:roleTier(quality),
  } as const;
  const initial=qualityTiers.indexOf(base.requestedTier);
  for(let i=initial;i>=0;i--){
    const tier=qualityTiers[i]!;
    if(!channels.length)break;
    const maps:MapPlan[]=channels.map(role=>{
      const v=material.maps![role]!.variants;
      const chosen=(i===2?v.cinematic??v.standard:i===1?v.standard:undefined)??v.performance;
      return {...chosen,role,colorSpace:aetherMapSemantics[role],
        rgba8Bytes:estimateAetherRgba8Bytes(chosen.width,chosen.height,chosen.mips)};
    });
    // Counting aliases separately is deliberately conservative; only a renderer
    // that actually shares resident allocations can subtract duplicate bytes.
    const decoded=maps.reduce((a,v)=>a+v.rgba8Bytes,0),download=maps.reduce((a,v)=>a+v.maxBytes,0);
    if(decoded<=limits.maxRgba8Bytes&&download<=limits.maxDownloadBytes){
      return {...base,tier,maps,rgba8Bytes:decoded,downloadBytesMax:download,budgetFallback:false};
    }
  }
  return {...base,tier:null,maps:[] as MapPlan[],rgba8Bytes:0,downloadBytesMax:0,budgetFallback:channels.length>0};
}
