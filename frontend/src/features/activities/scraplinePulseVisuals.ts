import {
  AdditiveBlending, Color, DataTexture, DoubleSide, Group, LinearFilter, Mesh, MeshBasicMaterial, MeshStandardMaterial,
  RingGeometry, RGBAFormat, SphereGeometry, Sprite, SpriteMaterial, Vector3, type Object3D,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import {
  scraplinePulseMount, scraplinePulsePart,scraplinePulseYaw, SCRAPLINE_PIP_SCALE, SCRAPLINE_PULSE_CHARGE_TICKS,
  type ScraplineLocalMatch,
} from './scraplineLocalMatch';
import { SCRAPLINE_CELL_METRES } from './scraplineSimulation';
import { mountAetherParticles } from './clientParticleThree';
import { mountAetherFluxRibbon } from './clientFluxRibbonThree';
import { createScraplinePulseParticles, SCRAPLINE_PULSE_COLORS, SCRAPLINE_PULSE_IMPACT_STYLE } from './scraplinePulseParticles';

const url=new URL('./scraplineCatalogAssets/pip-2.glb',import.meta.url).href;
const sides=['player','bot'] as const;
const CELL=SCRAPLINE_CELL_METRES;
const sphere=()=>new SphereGeometry(1,12,8);

/** Tiny shared procedural mask. Keep the envelope independent of full-scene bloom. */
function makePulseHalo(){
  const size=32,data=new Uint8Array(size*size*4);
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const d=Math.hypot((x+.5)/size*2-1,(y+.5)/size*2-1);
    const v=Math.max(0,1-d*d),i=(y*size+x)*4;
    data[i]=data[i+1]=data[i+2]=255;data[i+3]=Math.round(255*v**3);
  }
  const map=new DataTexture(data,size,size,RGBAFormat);
  map.minFilter=map.magFilter=LinearFilter;map.needsUpdate=true;
  return map;
}

/** Samples resolved local-match ticks. Drawing never creates or hits a shot. */
export function mountScraplinePulseVisuals(scene:Object3D,roots:readonly Object3D[],invalidate:()=>void,signal?:AbortSignal,onModel?:()=>void) {
  const shape=sphere(),ringGeometry=new RingGeometry(.78,1,32),haloMap=makePulseHalo();
  const group=new Group();scene.add(group);
  const reducedMotion=typeof matchMedia==='function'&&matchMedia('(prefers-reduced-motion: reduce)').matches;
  const particles=mountAetherParticles(group,{profile:'high',reducedMotion});
  const emitPulseParticles=createScraplinePulseParticles();
  const emit=(spec:Parameters<typeof particles.burst>[0])=>particles.burst(spec);
  let live=true,asset:Object3D|undefined;
  const samples=sides.map((side,i)=>{
    const tint=new Color(SCRAPLINE_PULSE_COLORS[side]);
    const light=(color:Color|number=tint)=>new MeshBasicMaterial({
      color,transparent:true,opacity:.85,blending:AdditiveBlending,depthWrite:false,
    });
    const envelope=(color:Color|number=tint)=>new Sprite(new SpriteMaterial({
      color,map:haloMap,transparent:true,opacity:.6,blending:AdditiveBlending,depthWrite:false,
    }));
    const sheath=new Mesh(shape,light(tint)),core=new Mesh(shape,light(new Color(0xebffff).multiplyScalar(3.35)));
    const halo=envelope(),flash=envelope();
    const ring=new Mesh(ringGeometry,light(tint));
    ring.material.side=DoubleSide;ring.material.forceSinglePass=true;
    for(const node of [halo,sheath,core,flash,ring]){
      node.visible=false;group.add(node);
    }
    halo.renderOrder=5;sheath.renderOrder=6;core.renderOrder=7;flash.renderOrder=7;ring.renderOrder=6;
    const ribbon=mountAetherFluxRibbon(group,{
      color:SCRAPLINE_PULSE_COLORS[side],maxSamples:22,duration:.16,
      minDistance:.07,maxSegment:2.6,width:.14,reducedMotion,
    });
    const mount=new Group();mount.scale.setScalar(SCRAPLINE_PIP_SCALE/CELL);roots[i]!.add(mount);
    return {side,sheath,core,halo,flash,ring,mount,ribbon,ribbonShot:null as number|null,yaw:undefined as Object3D|undefined,elevation:undefined as Object3D|undefined,
      emissive:[] as MeshStandardMaterial[],viewMat:[] as MeshStandardMaterial[]};
  });
  const put=(o:Object3D,p:{x:number;y:number;z:number})=>o.position.set(p.x/CELL,p.y/CELL,p.z/CELL);
  const release=(root:Object3D)=>{
    const geometries=new Set<{dispose():void}>(),materials=new Set<{dispose():void}>();
    root.traverse(o=>{if(o instanceof Mesh){
      geometries.add(o.geometry);
      for(const item of Array.isArray(o.material)?o.material:[o.material])materials.add(item);
    }});
    for(const item of [...geometries,...materials])item.dispose();
  };
  void fetch(url,{signal}).then(res=>{
    if(!res.ok)throw new Error('Pulse asset unavailable');
    return res.arrayBuffer();
  }).then(data=>new GLTFLoader().parseAsync(data,'')).then(result=>{
    if(!live||signal?.aborted){release(result.scene);return;}
    asset=result.scene;
    for(const row of samples){
      const clone=asset.clone(true);
      row.yaw=clone.getObjectByName('yaw_swivel');row.elevation=clone.getObjectByName('head_tilt');
      clone.traverse(o=>{
        if(!(o instanceof Mesh)||!(o.material instanceof MeshStandardMaterial))return;
        o.castShadow=true;o.receiveShadow=true;
        o.material=o.material.clone();row.viewMat.push(o.material);
        if(o.material.name==='Energized Optics'){
          row.emissive.push(o.material);
          o.material.emissive.setHex(row.side==='player'?0x3acaff:0xf84566);
          o.material.color.setHex(row.side==='player'?0x8cddf4:0xf38591);
        }
      });
      row.mount.add(clone);
    }
    onModel?.();invalidate();
  }).catch(()=>{ /* The local simulation and effects still work if art is unavailable. */ });
  const direction=new Vector3(),up=new Vector3(0,0,1),normal=new Vector3();
  return {
    sync(match:ScraplineLocalMatch,dtSeconds:number){

      for(const row of samples){
        const {side,sheath,core,halo,flash,ring,mount,yaw,elevation,emissive}=row;
        const actor=side==='player'?match.player:match.bot;
        const liveShot=match.shots[side],impact=match.pulses[side];
        emitPulseParticles({side,tick:match.tick,shot:liveShot,impact},emit);
        const moving=liveShot?.launchedAt!=null;
        const charge=liveShot&&!moving?Math.max(0,1-(liveShot.readyAt-match.tick)/SCRAPLINE_PULSE_CHARGE_TICKS):0;
        const age=moving?match.tick-liveShot.launchedAt!:Infinity;
        const recoil=Math.max(0,1-age/11)**2;
        const kick=age>=0&&age<5?(1-age/5):0;
        const active=scraplinePulsePart(actor.blueprint);
        mount.visible=!!active&&!actor.coreDestroyed;
        mount.rotation.y=scraplinePulseYaw(active);
        const m=scraplinePulseMount(actor.blueprint);
        // Active 3D mount lives at its exact placed cell; standby modules remain instanced.
        put(mount,m);
        if(yaw)yaw.rotation.y=moving?0:Math.sin(match.tick*.025+(side==='bot'?1:0))*.105*(1-charge)**2;
        if(elevation){
          elevation.rotation.x=(liveShot?.launchedAt==null?charge*-.04:.078)-recoil*.24;
          elevation.position.z=-recoil*.15;
        }
        for(const mat of emissive)mat.emissiveIntensity=.9+charge*2.7+recoil*4;
        const launch=moving&&liveShot?liveShot.launchedAt:null;
        if(launch!==row.ribbonShot){
          row.ribbon.breakTrail();
          row.ribbonShot=launch;
          if(launch!==null&&liveShot){
            const {x,y,z}=liveShot.from;row.ribbon.sample({x:x/CELL,y:y/CELL,z:z/CELL});
          }
        }
        sheath.visible=core.visible=halo.visible=!!moving;
        if(moving&&liveShot){
          put(core,liveShot.position);
          row.ribbon.sample(core.position);
          direction.set(liveShot.direction.x,liveShot.direction.y,liveShot.direction.z).normalize();
          core.quaternion.setFromUnitVectors(up,direction);
          sheath.quaternion.copy(core.quaternion);
          sheath.position.copy(core.position).addScaledVector(direction,-.04);
          halo.position.copy(core.position);
          core.scale.set(.053,.053,.27);
          sheath.scale.set(.104,.104,.32);
          sheath.material.opacity=.61;
          halo.scale.setScalar(reducedMotion?.36:.52);
          halo.material.opacity=reducedMotion?.37:.64;
        }
        row.ribbon.advance(dtSeconds);
        flash.visible=!!liveShot&&(charge>.25||kick>0);
        if(flash.visible&&liveShot){
          put(flash,liveShot.from);
          flash.scale.setScalar(kick>0?.24+kick*.32:.075+charge*.16);
          flash.material.opacity=kick>0?.52+kick*.24:.25+charge*.50;
        }
        const style=impact&&impact.kind!=='miss'?SCRAPLINE_PULSE_IMPACT_STYLE[impact.kind]:null;
        const t=impact&&style?(match.tick-impact.tick)/style.ticks:1;
        ring.visible=!!style&&t>=0&&t<1;
        if(ring.visible&&impact&&style){
          put(ring,impact.to);
          normal.set(impact.from.x-impact.to.x,Math.max(.15,impact.from.y-impact.to.y),impact.from.z-impact.to.z).normalize();
          ring.quaternion.setFromUnitVectors(up,normal);
          ring.position.addScaledVector(normal,.025);
          ring.scale.setScalar(.17+t*style.radius*(reducedMotion?.65:1));
          ring.material.opacity=(1-t)**2*(reducedMotion?.43:.69);
        }
      }
      particles.advance(dtSeconds);
      invalidate();
      return particles.count;
    },
    dispose(){
      live=false;particles.dispose();group.removeFromParent();shape.dispose();ringGeometry.dispose();haloMap.dispose();
      if(asset)release(asset);
      for(const row of samples){
        row.ribbon.dispose();row.mount.removeFromParent();
        for(const mat of row.viewMat)mat.dispose();
        for(const node of [row.sheath,row.core,row.halo,row.flash,row.ring])node.material.dispose();
      }
    },
  };
}
