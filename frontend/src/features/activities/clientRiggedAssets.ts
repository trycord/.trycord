import type { AnimationMixer, Object3D, Material, Texture, BufferGeometry, Skeleton } from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { createClientAssets, type AssetSpec } from './clientAssets';
import { CLIENT_GLB_TEXTURE_BUDGET, validateClientGlb } from './clientGlbEnvelope';

type Rig = { scene:Object3D; clips:readonly string[]; play:(name:string,fadeSeconds?:number)=>boolean;
  update:(seconds:number)=>void; dispose:()=>void };
const cancelled=()=>new DOMException('GLB lease released','AbortError');

function disposeSource(gltf:GLTF) {
  const materials=new Set<Material>(),textures=new Set<Texture>(),geometry=new Set<BufferGeometry>();
  const skeletons=new Set<Skeleton>(),images=new Set<ImageBitmap>();
  for(const scene of gltf.scenes)scene.traverse(node=>{
    const mesh=node as Object3D & {geometry?:BufferGeometry;material?:Material|Material[];skeleton?:Skeleton};
    if(mesh.geometry)geometry.add(mesh.geometry);
    if(mesh.skeleton)skeletons.add(mesh.skeleton);
    if(mesh.material)for(const m of Array.isArray(mesh.material)?mesh.material:[mesh.material])materials.add(m);
  });
  for (const material of materials)for(const value of Object.values(material)){
    if(value?.isTexture)textures.add(value);
  }
  for(const t of textures){
    if(typeof ImageBitmap!=='undefined'&&t.source.data instanceof ImageBitmap)images.add(t.source.data);
    t.dispose();
  }
  for(const s of skeletons)s.dispose();
  for(const m of materials)m.dispose();
  for(const g of geometry)g.dispose();
  for(const image of images)image.close();
}

async function makeRig(gltf:GLTF):Promise<Rig>{
  const [{AnimationMixer},{clone}]=await Promise.all([
    import('three'),import('three/addons/utils/SkeletonUtils.js'),
  ]);
  const scene=clone(gltf.scene);
  const mixer=new AnimationMixer(scene);
  let live=true,current:ReturnType<AnimationMixer['clipAction']>|undefined;
  const clips=gltf.animations.map(clip=>clip.name);
  return {scene,clips,play(name,fadeSeconds=.15){
    if(!live)return false;
    const clip=gltf.animations.find(c=>c.name===name);
    if(!clip)return false;
    const action=mixer.clipAction(clip);
    if(current===action)return true;
    const fade=Number.isFinite(fadeSeconds)?Math.min(1,Math.max(0,fadeSeconds)):0;
    action.reset().play();
    if(current){
      if(fade)current.crossFadeTo(action,fade,false);
      else current.stop();
    }
    current=action;
    return true;
  },update(seconds){
    if(live&&Number.isFinite(seconds)&&seconds>0)mixer.update(Math.min(.1,seconds));
  },dispose(){
    if(!live)return;
    live=false;
    mixer.stopAllAction();mixer.uncacheRoot(scene);scene.removeFromParent();
    const skins=new Set<Skeleton>();
    scene.traverse(node=>{
      const s=(node as Object3D & {skeleton?:Skeleton}).skeleton;
      if(s)skins.add(s);
    });
    for(const s of skins)s.dispose();
  }};
}

/**
 * Each lease owns an independently posed clone; geometry and PBR materials
 * live on the shared template until its last lease goes away.
 */
export type RiggedAssetSpec=AssetSpec & Readonly<{maxDecodedTexels?:number}>;

export function createClientRiggedAssets(base:URL,manifest:Readonly<Record<string,RiggedAssetSpec>>,transport:typeof fetch=fetch){
  const budgets=new Map<string,number>();
  for(const [id,spec] of Object.entries(manifest)){
    const budget=spec.maxDecodedTexels??CLIENT_GLB_TEXTURE_BUDGET;
    if(!Number.isSafeInteger(budget)||budget<1||budget>CLIENT_GLB_TEXTURE_BUDGET)throw new TypeError('Invalid GLB texture budget: '+id);
    budgets.set(id,budget);
  }
  const bytes=createClientAssets(base,manifest,transport);
  type Entry={refs:number;cancelled:boolean;source?:GLTF;download:ReturnType<typeof bytes.acquire>;ready:Promise<GLTF>};
  const entries=new Map<string,Entry>();
  let closed=false;
  const live=new Set<()=>void>();
  function retire(e:Entry){
    e.cancelled=true;e.download.release();
    if(e.source){disposeSource(e.source);e.source=undefined;}
  }
  return {acquire(id:string){
    if(closed)throw new Error('GLB pool disposed');
    let cached=entries.get(id);
    if(!cached){
      const download=bytes.acquire(id);
      const e:Entry={refs:0,cancelled:false,download,ready:Promise.resolve().then(async()=>{
        const glb=await (await download.ready).arrayBuffer();
        download.release();
        if(e.cancelled)throw cancelled();
        validateClientGlb(glb,budgets.get(id));
        const {GLTFLoader}=await import('three/addons/loaders/GLTFLoader.js');
        if(e.cancelled)throw cancelled();
        const gltf=await new GLTFLoader().parseAsync(glb,'');
        if(e.cancelled){disposeSource(gltf);throw cancelled();}
        e.source=gltf;
        return gltf;
      })};
      cached=e;entries.set(id,e);
    }
    const e=cached;e.refs++;
    let held=true,rig:Rig|undefined;
    const release=()=>{
      if(!held)return;
      held=false;live.delete(release);
      rig?.dispose();rig=undefined;
      if(--e.refs===0){
        if(entries.get(id)===e)entries.delete(id);
        retire(e);
      }
    };
    live.add(release);
    const ready=e.ready.then(async gltf=>{
      if(!held)throw cancelled();
      const mounted=await makeRig(gltf);
      if(!held){mounted.dispose();throw cancelled();}
      rig=mounted;return rig;
    }).catch(error=>{
      // Failed acquisitions have no usable rig and must not pin a rejected entry.
      release();throw error;
    });
    return {ready,release};
  },dispose(){
    if(closed)return;
    closed=true;
    for(const release of live)release();
    bytes.dispose();
  }};
}
