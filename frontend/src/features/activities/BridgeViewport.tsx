import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { bridgeActors, bridgeScene, defaultBridgeCamera, focusBridgeStation, nearbyBridgeStation, walkBridge, type BridgeCamera } from './bridgeGeometry';
import { disposeRelayWorld, paintRelayWorld } from './relayWebGL';
import type { Face, Vec } from './relayModels';
import type { Assignment, Ship, Station } from './bridgeSimulation';

const dirs:Record<string,[number,number]>={w:[1,0],s:[-1,0],a:[0,-1],d:[0,1]};
const clamp=(value:number,min:number,max:number)=>Math.max(min,Math.min(max,value));
const tiers={potato:.44,low:.58,medium:.76,high:1,ultra:1.28} as const;
export type BridgeQuality=keyof typeof tiers;
type Props={ship:Ship;assignments:Assignment;active:boolean;focus:{station:Station;revision:number}|null;select:(station:Station)=>void;quality:BridgeQuality};

function fallback(ctx:CanvasRenderingContext2D,camera:BridgeCamera,actors:Face[],w:number,h:number){
  const c=Math.cos(camera.yaw),s=Math.sin(camera.yaw),cp=Math.cos(camera.pitch),sp=Math.sin(camera.pitch),near=.145;
  const toCamera=(p:Vec)=>{
    const x=p.x-camera.player.x,y=p.y-camera.player.y,z=p.z-camera.player.z;
    const f=x*s+z*c;
    return {x:x*c-z*s,y:y*cp-f*sp,z:f*cp+y*sp};
  };
  const focal=w*.66,mid=h*.46;
  const faces:{points:Vec[];color:string;depth:number}[]=[];
  for(const face of [...bridgeScene,...actors]){
    const points=face.points.map(toCamera),out:Vec[]=[];
    for(let i=0;i<points.length;i++){
      const a=points[i]!,b=points[(i+1)%points.length]!;
      if(a.z>=near)out.push(a);
      if((a.z>=near)!==(b.z>=near)){
        const t=(near-a.z)/(b.z-a.z);
        out.push({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t,z:near});
      }
    }
    if(out.length>=3)faces.push({points:out,color:face.color,depth:out.reduce((sum,p)=>sum+p.z,0)/out.length});
  }
  faces.sort((a,b)=>b.depth-a.depth);
  for(const face of faces){
    ctx.beginPath();
    face.points.forEach((p,i)=>{
      const x=w/2+p.x/p.z*focal,y=mid-p.y/p.z*focal;
      if(i)ctx.lineTo(x,y);else ctx.moveTo(x,y);
    });
    ctx.closePath();ctx.fillStyle=face.color;ctx.fill();
  }
}

export default function BridgeViewport({ship,assignments,active,focus,select,quality}:Props){
  const canvas=useRef<HTMLCanvasElement>(null),camera=useRef(defaultBridgeCamera()), keys=useRef(new Set<string>());
  const options=useRef({ship,assignments,active,quality});
  options.current={ship,assignments,active,quality};
  const guard=useRef<{id:number;x:number;y:number;movement:number}|null>(null);
  const [nearby,setNearby]=useState<Station>();
  useEffect(()=>{
    if(focus){camera.current=focusBridgeStation(focus.station);keys.current.clear();}
  },[focus]);
  useEffect(()=>{
    const node=canvas.current,ctx=node?.getContext('2d',{alpha:false});
    if(!node||!ctx)return;
    let last=0,id=0,size={width:node.clientWidth,height:node.clientHeight};
    let lastShip:Ship|undefined,lastAssignments:Assignment|undefined;
    let actors:Face[]=[],previousFrame='',idle=false;
    const measure=()=>{size={width:node.clientWidth,height:node.clientHeight};};
    const observer=typeof ResizeObserver==='function'
      ?new ResizeObserver(([entry])=>{if(entry)size={width:entry.contentRect.width,height:entry.contentRect.height};})
      :null;
    observer?.observe(node);
    if(!observer)window.addEventListener('resize',measure);
    const clear=()=>{keys.current.clear();guard.current=null;};
    window.addEventListener('blur',clear);
    function draw(now:number){
      const o=options.current;
      if(document.visibilityState==='visible'&&size.width>1&&size.height>1){
        const dt=last?Math.min(.06,(now-last)/1000):0;
        if(o.active&&keys.current.size){
          let f=0,r=0;
          for(const key of keys.current){f+=dirs[key]?.[0]??0;r+=dirs[key]?.[1]??0;}
          camera.current=walkBridge(camera.current,f,r,dt);
        }
        setNearby(nearbyBridgeStation(camera.current));
        const actorsChanged=o.ship!==lastShip||o.assignments!==lastAssignments;
        if(actorsChanged){
          actors=bridgeActors(o.ship,o.assignments);lastShip=o.ship;lastAssignments=o.assignments;
        }
        const scale=tiers[o.quality]*Math.min(1.35,window.devicePixelRatio||1);
        const w=Math.min(1920,Math.max(200,Math.round(size.width*scale))),h=Math.min(1000,Math.max(165,Math.round(size.height*scale)));
        const {player,yaw,pitch}=camera.current;
        const frameKey=[w,h,player.x,player.y,player.z,yaw,pitch,o.quality].join(',');
        if(actorsChanged||frameKey!==previousFrame){
          previousFrame=frameKey;
          if(node!.width!==w||node!.height!==h){node!.width=w;node!.height=h;}
          ctx!.fillStyle='#081321';ctx!.fillRect(0,0,w,h);
          const detail=Object.keys(tiers).indexOf(o.quality);
          if(!paintRelayWorld(ctx!,camera.current,bridgeScene,actors,'#172538',detail,w,h))fallback(ctx!,camera.current,actors,w,h);
        }
      }
      last=now;idle=!o.active||document.visibilityState==='hidden';
      id=idle?window.setTimeout(()=>draw(performance.now()),90):requestAnimationFrame(draw);
    }
    id=requestAnimationFrame(draw);
    return ()=>{observer?.disconnect();window.removeEventListener('resize',measure);window.removeEventListener('blur',clear);if(idle)clearTimeout(id);else cancelAnimationFrame(id);disposeRelayWorld(node);};
  },[]);
  const turn=(yaw:number,pitch:number)=>{
    const eye=camera.current;
    eye.yaw+=yaw;eye.pitch=clamp(eye.pitch+pitch,-1.02,1.02);
  };
  function drag(event:PointerEvent<HTMLCanvasElement>){
    const start=guard.current;
    if(!active||!start||start.id!==event.pointerId)return;
    const dx=event.clientX-start.x,dy=event.clientY-start.y;
    turn(dx*.004,dy*.004);
    start.x=event.clientX;start.y=event.clientY;start.movement+=Math.hypot(dx,dy);
  }
  const hold=(key:string)=>({
    onPointerDown:(event:PointerEvent<HTMLButtonElement>)=>{event.currentTarget.setPointerCapture(event.pointerId);keys.current.add(key);},
    onPointerUp:()=>keys.current.delete(key),onPointerCancel:()=>keys.current.delete(key),onLostPointerCapture:()=>keys.current.delete(key),
  });
  return <div className="tc-bridge-forward">
    <canvas ref={canvas} aria-label="Three-dimensional Bridge cockpit" tabIndex={active?0:-1}
      onBlur={()=>keys.current.clear()}
      onPointerDown={event=>{
        if(!active)return;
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
        if(dirs[key]){event.preventDefault();keys.current.add(key);}
        else if(key==='e'&&nearby){event.preventDefault();select(nearby);}
        else if(key.startsWith('arrow')){
          event.preventDefault();
          turn(key==='arrowleft'?-.066:key==='arrowright'?.066:0,key==='arrowup'?.044:key==='arrowdown'?-.044:0);
        }
      }}
      onKeyUp={event=>keys.current.delete(event.key.toLowerCase())}
    />
    <div className="tc-bridge-screen-label"><strong>Command deck</strong><span>TSV Wayfarer</span></div>
    {active&&nearby?<button type="button" className="tc-bridge-nearby" onClick={()=>select(nearby)}>Use {nearby} console</button>:null}
    {active?<div className="tc-bridge-walk-controls" aria-label="Walk around the bridge">
      {(['w','a','s','d'] as const).map((key,i)=><button type="button" key={key} aria-label={['Walk forward','Step left','Walk backward','Step right'][i]} {...hold(key)}>{['↑','←','↓','→'][i]}</button>)}
    </div>:null}
  </div>;
}
