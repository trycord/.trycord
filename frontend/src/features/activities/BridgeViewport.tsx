import { createMeshLod, type MeshDetail } from './clientMeshLod';
import { createClientHeldActions } from './clientHeldActions';
import { useClientInput } from './clientInput';
import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { bridgeActors, bridgeVesselPlacement, bridgeFill, bridgeScene, defaultBridgeCamera, focusBridgeStation, nearbyBridgeStation, walkBridge } from './bridgeGeometry';
import { disposeClientWorld, onClientWorldLost, paintClientWorld } from './clientWorldRenderer';
import type { SceneFace as Face } from './clientSceneTypes';
import { startClientSceneLoop } from './clientSceneLoop';
import { createClientAngleTransition } from './clientAngleTransition';
import { bridgeFixedScales, type BridgeQuality } from './BridgeGraphics';
import { advanceBridgeCoolingPose,initialBridgeCoolingPose } from './bridgeCoolingMotion';
import { createClientRenderQuality } from './clientRenderQuality';
import type { Assignment, Ship, Station } from './bridgeSimulation';

const dirs:Record<string,[number,number]>={w:[1,0],s:[-1,0],a:[0,-1],d:[0,1]};
const clamp=(value:number,min:number,max:number)=>Math.max(min,Math.min(max,value));
const fixedOrder=Object.keys(bridgeFixedScales);
type Props={ship:Ship;assignments:Assignment;active:boolean;focus:{station:Station;revision:number}|null;select:(station:Station)=>void;quality:BridgeQuality;showNearby?:boolean};


export default function BridgeViewport({ship,assignments,active,focus,select,quality,showNearby=true}:Props){
  const canvas=useRef<HTMLCanvasElement>(null),camera=useRef(defaultBridgeCamera()), keys=useRef(createClientHeldActions<string>());
  const options=useRef({ship,assignments,active,quality});
  options.current={ship,assignments,active,quality};
  const guard=useRef<{id:number;x:number;y:number;movement:number}|null>(null);
  const {touch,trackPointer}=useClientInput();
  useEffect(()=>{if(!touch)keys.current.clearPointer();},[touch]);
  const [nearby,setNearby]=useState<Station>();
  const invalidate=useRef(()=>{});
  const focusMotion=useRef<{
    transition:ReturnType<typeof createClientAngleTransition>;
    destination:ReturnType<typeof focusBridgeStation>;
  }|null>(null);
  const motionPreference=useRef<MediaQueryList|null>(null);
  useEffect(()=>{
    const preference=window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if(!preference)return;
    motionPreference.current=preference;
    const change=()=>{
      if(preference.matches&&focusMotion.current){
        camera.current=focusMotion.current.destination;focusMotion.current=null;
      }
      invalidate.current();
    };
    preference.addEventListener?.('change',change);
    return ()=>{preference.removeEventListener?.('change',change);motionPreference.current=null;};
  },[]);
  useEffect(()=>{
    if(!active){keys.current.clear();guard.current=null;
      if(focusMotion.current){camera.current=focusMotion.current.destination;focusMotion.current=null;}
    }
    invalidate.current();
  },[ship,assignments,active,quality]);
  useEffect(()=>{
    if(!focus)return;
    const destination=focusBridgeStation(focus.station);
    const origin=camera.current;
    keys.current.clear();guard.current=null;
    // Keep the existing station position cut: interpolating position could take
    // a camera through furniture or change local collision/interactions.
    if(!options.current.active||!motionPreference.current||motionPreference.current.matches||document.hidden){
      focusMotion.current=null;camera.current=destination;
    }else{
      focusMotion.current={transition:createClientAngleTransition(origin,destination,220),destination};
      camera.current={...destination,yaw:origin.yaw,pitch:origin.pitch};
    }
    invalidate.current();
  },[focus]);
  useEffect(()=>{
    const node=canvas.current,ctx=node?.getContext('2d',{alpha:false});
    if(!node||!ctx)return;
    let lastShip:Ship|undefined,lastAssignments:Assignment|undefined,lastLod:MeshDetail|undefined,lastHarbor:boolean|undefined;
    let lastReduced:boolean|undefined,lastActive:boolean|undefined;
    let cooling=initialBridgeCoolingPose(options.current.ship);
    const vesselLod=createMeshLod({near:25,mid:36,hysteresis:1.75});
    let actors:Face[]=[],previousFrame='',previousQuality:BridgeQuality|undefined,advancing=false;
    let qualityGovernor=createClientRenderQuality();
    const loop=startClientSceneLoop(node,({elapsedMs,width,height})=>{
      const o=options.current,dt=Math.min(.06,(elapsedMs??16)/1000);
      if(previousQuality!==o.quality){vesselLod.reset();qualityGovernor=createClientRenderQuality();previousQuality=o.quality;advancing=false;}
      const moving=o.active&&keys.current.size>0;
      const motion=focusMotion.current;
      if(motion){
        const {angles,complete}=motion.transition.step(elapsedMs===null?null:Math.min(50,elapsedMs));
        camera.current={...camera.current,...angles};
        if(complete)focusMotion.current=null;
      }
      const adaptiveScale=o.quality==='adaptive'
        ?qualityGovernor.sample(moving&&advancing?elapsedMs:null):null;
      advancing=false;
      if(moving){
        let f=0,r=0;
        for(const key of keys.current){f+=dirs[key]?.[0]??0;r+=dirs[key]?.[1]??0;}
        camera.current=walkBridge(camera.current,f,r,dt);
      }
      setNearby(nearbyBridgeStation(camera.current));
      const {harbor,at}=bridgeVesselPlacement(o.ship), eye=camera.current.player;
      if(harbor!==lastHarbor){vesselLod.reset();lastHarbor=harbor;}
      const lod=vesselLod.select(Math.hypot(at.x-eye.x,at.y-eye.y,at.z-eye.z),o.quality);
      const reduced=motionPreference.current?.matches??false;
      const actorsChanged=o.ship!==lastShip||o.assignments!==lastAssignments||lod!==lastLod||reduced!==lastReduced||o.active!==lastActive;
      if(actorsChanged){
        cooling=advanceBridgeCoolingPose(cooling,o.ship,o.active&&!reduced);
        lastReduced=reduced;lastActive=o.active;
        actors=bridgeActors(o.ship,o.assignments,lod,cooling);lastShip=o.ship;lastAssignments=o.assignments;lastLod=lod;
      }
      const tier=o.quality==='adaptive'?'medium':o.quality;
      const scale=(adaptiveScale??bridgeFixedScales[tier])*Math.min(1.35,window.devicePixelRatio||1);
      const ratio=Math.min(scale,1920/width,1000/height,Math.sqrt(1_900_000/(width*height)));
      const w=Math.max(1,Math.round(width*ratio)),h=Math.max(1,Math.round(height*ratio));
      const {player,yaw,pitch}=camera.current;
      const frameKey=[w,h,player.x,player.y,player.z,yaw,pitch,o.quality].join(',');
      if(actorsChanged||frameKey!==previousFrame){
        previousFrame=frameKey;
        if(node.width!==w||node.height!==h){node.width=w;node.height=h;}
        ctx.fillStyle='#081321';ctx.fillRect(0,0,w,h);
        advancing=moving;
        const detail=fixedOrder.indexOf(tier);
        paintClientWorld(ctx,camera.current,bridgeScene,actors,'#172538',detail,w,h,bridgeFill(o.ship));
      }

      return moving||focusMotion.current!==null;
    },()=>{
      keys.current.clear();guard.current=null;advancing=false;qualityGovernor.interrupt();
      if(focusMotion.current){camera.current=focusMotion.current.destination;focusMotion.current=null;invalidate.current();}
    });
    invalidate.current=loop.invalidate;
    const unbindLoss=onClientWorldLost(node,()=>{previousFrame='';loop.invalidate();});
    return ()=>{unbindLoss();loop.dispose();invalidate.current=()=>{};disposeClientWorld(node);};
  },[]);
  useEffect(()=>{ if(active)canvas.current?.focus({preventScroll:true}); },[active]);
  const turn=(yaw:number,pitch:number)=>{
    focusMotion.current=null;
    const eye=camera.current;
    eye.yaw+=yaw;eye.pitch=clamp(eye.pitch+pitch,-1.02,1.02);invalidate.current();
  };
  function drag(event:PointerEvent<HTMLCanvasElement>){
    const start=guard.current;
    if(!active||!start||start.id!==event.pointerId)return;
    const dx=event.clientX-start.x,dy=event.clientY-start.y;
    turn(dx*.004,dy*.004);
    start.x=event.clientX;start.y=event.clientY;start.movement+=Math.hypot(dx,dy);
  }
  const hold=(key:string)=>keys.current.bindPointer(key,()=>{focusMotion.current=null;invalidate.current();});
  return <div className="tc-bridge-forward" onPointerDownCapture={trackPointer}>
    <canvas ref={canvas} aria-label="Three-dimensional Bridge cockpit" tabIndex={active?0:-1}
      onBlur={()=>keys.current.clearKeyboard()}
      onPointerDown={event=>{
        if(!active)return;
        focusMotion.current=null;
        event.currentTarget.focus({preventScroll:true});event.currentTarget.setPointerCapture(event.pointerId);
        guard.current={id:event.pointerId,x:event.clientX,y:event.clientY,movement:0};
      }}
      onPointerMove={drag} onPointerCancel={()=>{guard.current=null;}}
      onPointerUp={()=>{
        if(guard.current&&guard.current.movement<6&&nearby)select(nearby);
        guard.current=null;
      }}
      onKeyDown={event=>{
        if(!active||event.altKey||event.metaKey||event.ctrlKey)return;
        const key=event.key.toLowerCase();
        if(dirs[key]){event.preventDefault();focusMotion.current=null;keys.current.press(key,key);invalidate.current();}
        else if(key==='e'&&nearby){event.preventDefault();select(nearby);}
        else if(key.startsWith('arrow')){
          event.preventDefault();
          turn(key==='arrowleft'?-.066:key==='arrowright'?.066:0,key==='arrowup'?.044:key==='arrowdown'?-.044:0);
        }
      }}
      onKeyUp={event=>keys.current.release(event.key.toLowerCase())}
    />
    <div className="tc-bridge-screen-label"><strong>Command deck</strong><span>TSV Wayfarer</span></div>
    {active&&nearby&&showNearby?<button type="button" className="tc-bridge-nearby" onClick={()=>select(nearby)}>Use {nearby} console</button>:null}
    {active&&touch?<div className="tc-bridge-walk-controls" aria-label="Walk around the bridge">
      {(['w','a','s','d'] as const).map((key,i)=><button type="button" key={key} aria-label={['Walk forward','Step left','Walk backward','Step right'][i]} {...hold(key)}>{['↑','←','↓','→'][i]}</button>)}
    </div>:null}
  </div>;
}
