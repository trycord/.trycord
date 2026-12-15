import {useEffect,useRef,useState,type PointerEvent} from 'react';
import {ROOMS,type Action,type RoomId,type ScenarioView} from '../../../../backend/src/services/activities/blackout/scenario.mjs';
import {blackoutCanStand,blackoutCoverCamera,blackoutStart,lightBlackoutScene,type BlackoutScene} from './blackoutScene';
import {paintSceneFallback} from './clientSceneFallback';
import {disposeRelayWorld,paintRelayWorld} from './relayWebGL';

type Camera=ReturnType<typeof blackoutStart>;
type Target={key:string;label:string;blocked:boolean;ready:boolean;action:Action};
const clamp=(v:number,lo:number,hi:number)=>Math.max(lo,Math.min(hi,v));
const moves:Record<string,[number,number]>={w:[1,0],s:[-1,0],a:[0,-1],d:[0,1]};

export function sceneTarget(view:ScenarioView,scene:BlackoutScene,camera:Camera):Target|null {
  if(view.hiding)return view.version>=2?{key:'stand',label:'Leave cover',ready:true,blocked:false,action:{type:'stand'}}:null;
  const eyes=camera.player, cp=Math.cos(camera.pitch), vx=Math.sin(camera.yaw)*cp,vy=Math.sin(camera.pitch),vz=Math.cos(camera.yaw)*cp;
  let best:Target|null=null,score=.91;
  const test=(key:string,label:string,action:Action,point:{x:number;y:number;z:number},range:number,blocked=false)=>{
    const x=point.x-eyes.x,y=point.y-eyes.y,z=point.z-eyes.z,dist=Math.hypot(x,y,z);
    if(dist<.08||dist>10)return;
    const rank=(x*vx+y*vy+z*vz)/dist-dist*.003;
    if(rank>score){score=rank;best={key,label,action,blocked,ready:dist<range};}
  };
  for(const exit of scene.exits)test(exit.room,ROOMS[exit.room].name,{type:'move',room:exit.room},{...exit.at,y:1.55},2,!!exit.blocked);
  if(view.interaction&&scene.interaction)test('equipment',view.interaction.label,{type:'interact'},scene.interaction,2.4,!!view.interaction.blocked);
  if(scene.cover)test('cover','Take cover',{type:'hide'},{...scene.cover,y:1.02},2.4);
  return best;
}

export type BlackoutAim={target:RoomId|'equipment';revision:number};
export default function BlackoutViewport({view,scene,aim,act,onYaw}:{view:ScenarioView;scene:BlackoutScene;aim:BlackoutAim|null;act:(action:Action)=>void;onYaw:(yaw:number)=>void}){
  const node=useRef<HTMLCanvasElement>(null),camera=useRef(blackoutStart(scene));
  const keys=useRef(new Set<string>()),active=useRef<{id:number;x:number;y:number;travel:number}|null>(null);
  const old=useRef<{id:RoomId;hiding:boolean}|null>(null),invalidate=useRef(()=>{});
  const options=useRef({view,scene}); options.current={view,scene};
  const focus=useRef<Target|null>(null),[prompt,setPrompt]=useState<Target|null>(null);
  function refresh(){
    const {view:latest,scene:room}=options.current;
    const next=sceneTarget(latest,room,camera.current);
    const signature=(x:Target|null)=>x&&[x.key,x.label,x.ready,x.blocked].join('|');
    const changed=signature(next)!==signature(focus.current);focus.current=next;
    if(changed)setPrompt(next);
  }
  useEffect(()=>{
    if(old.current?.id!==view.player){camera.current=blackoutStart(scene,old.current?.id);keys.current.clear();}
    if(view.hiding&&!old.current?.hiding){
      camera.current=blackoutCoverCamera(scene)??camera.current;keys.current.clear();
    }else if(!view.hiding&&old.current?.hiding){camera.current.player.y=blackoutStart(scene).player.y;}
    old.current={id:view.player,hiding:view.hiding};onYaw(camera.current.yaw);refresh();invalidate.current();
  },[scene,view.player,view.hiding]);
  useEffect(()=>{
    if(!aim||view.hiding)return;
    const target=aim.target==='equipment'?scene.interaction:scene.exits.find(exit=>exit.room===aim.target)?.at;
    if(!target)return;
    const eye=camera.current,dx=target.x-eye.player.x,dz=target.z-eye.player.z;
    eye.yaw=Math.atan2(dx,dz);eye.pitch=aim.target==='equipment'?Math.atan2(target.y-eye.player.y,Math.hypot(dx,dz)):0;
    onYaw(eye.yaw);refresh();invalidate.current();node.current?.focus({preventScroll:true});
  },[aim]);
  useEffect(()=>{
    const canvas=node.current,ctx=canvas?.getContext('2d',{alpha:false});
    if(!canvas||!ctx)return;
    let frame=0,last=0;
    function plan(){if(!frame&&!document.hidden)frame=requestAnimationFrame(draw);}
    function draw(now:number){
      frame=0;
      if(document.hidden)return;
      const {view,scene}=options.current, eye=camera.current;
      if(!canvas!.clientWidth||!canvas!.clientHeight)return;
      if(keys.current.size&&!view.hiding){
        let f=0,r=0;
        for(const key of keys.current){f+=moves[key]?.[0]??0;r+=moves[key]?.[1]??0;}
        const speed=2.7*(last?Math.min(.045,(now-last)/1000):.016)/Math.max(1,Math.hypot(f,r));
        const p=eye.player,s=Math.sin(eye.yaw),c=Math.cos(eye.yaw);
        const dx=(f*s+r*c)*speed,dz=(f*c-r*s)*speed;
        if(blackoutCanStand(scene,p.x+dx,p.z))p.x+=dx;
        if(blackoutCanStand(scene,p.x,p.z+dz))p.z+=dz;
      }
      last=now;
      const scale=Math.min(1.25,devicePixelRatio||1),w=Math.min(1500,Math.round(canvas!.clientWidth*scale)),h=Math.min(820,Math.round(canvas!.clientHeight*scale));
      if(canvas!.width!==w||canvas!.height!==h){canvas!.width=w;canvas!.height=h;}
      ctx!.fillStyle=scene.ambient;ctx!.fillRect(0,0,w,h);
      const surfaces=lightBlackoutScene(scene,eye);
      if(!paintRelayWorld(ctx!,eye,surfaces,[],scene.fog,2,w,h))paintSceneFallback(ctx!,eye,surfaces,[],w,h);
      refresh();
      if(keys.current.size&&!view.hiding)plan();
    }
    const observer=typeof ResizeObserver==='function'?new ResizeObserver(plan):null;
    observer?.observe(canvas);
    const clear=()=>{keys.current.clear();active.current=null;last=0;};
    const visibility=()=>{clear();plan();};
    window.addEventListener('blur',clear);window.addEventListener('resize',plan);document.addEventListener('visibilitychange',visibility);
    invalidate.current=plan;plan();
    return ()=>{cancelAnimationFrame(frame);observer?.disconnect();invalidate.current=()=>{};
      window.removeEventListener('blur',clear);window.removeEventListener('resize',plan);document.removeEventListener('visibilitychange',visibility);disposeRelayWorld(canvas);};
  },[]);
  const rotate=(x:number,y:number)=>{
    const eye=camera.current;
    eye.yaw=(eye.yaw+x+Math.PI*2)%(Math.PI*2);eye.pitch=clamp(eye.pitch+y,-.8,.8);
    onYaw(eye.yaw);refresh();invalidate.current();
  };
  const use=()=>{if(focus.current?.ready&&!focus.current.blocked)act(focus.current.action);};
  const hold=(key:string)=>({
    onPointerDown:(event:PointerEvent<HTMLButtonElement>)=>{
      event.preventDefault();try{event.currentTarget.setPointerCapture(event.pointerId);}catch{ /* Release on pointer leave. */ }
      keys.current.add(key);invalidate.current();
    },
    onPointerUp:()=>keys.current.delete(key),onPointerCancel:()=>keys.current.delete(key),onLostPointerCapture:()=>keys.current.delete(key),
    onPointerLeave:(event:PointerEvent<HTMLButtonElement>)=>{if(!event.currentTarget.hasPointerCapture?.(event.pointerId))keys.current.delete(key);},
  });
  return <div className="tc-nightglass-field" data-lamp={view.lamp} data-hidden={view.hiding}>
    <canvas aria-label="First-person Nightglass observatory" ref={node} tabIndex={0} onBlur={()=>keys.current.clear()}
      onPointerDown={event=>{
        event.currentTarget.focus({preventScroll:true});
        try{event.currentTarget.setPointerCapture(event.pointerId);}catch{ /* Drag still works within canvas. */ }
        active.current={id:event.pointerId,x:event.clientX,y:event.clientY,travel:0};
      }}
      onPointerMove={event=>{
        const pointer=active.current;
        if(!pointer||pointer.id!==event.pointerId)return;
        const x=event.clientX-pointer.x,y=event.clientY-pointer.y;
        rotate(x*.005,-y*.005);pointer.x=event.clientX;pointer.y=event.clientY;pointer.travel+=Math.hypot(x,y);
      }}
      onLostPointerCapture={()=>{active.current=null;}} onPointerCancel={()=>{active.current=null;}}
      onPointerUp={event=>{if(active.current?.id===event.pointerId&&active.current.travel<6)use();active.current=null;}}
      onKeyDown={event=>{
        if(event.altKey||event.metaKey||event.ctrlKey)return;
        const key=event.key.toLowerCase();
        if(moves[key]&&!view.hiding){event.preventDefault();keys.current.add(key);invalidate.current();}
        else if(key==='arrowleft'||key==='arrowright'){event.preventDefault();rotate(key==='arrowleft'?-.083:.083,0);}
        else if(key==='arrowup'||key==='arrowdown'){event.preventDefault();rotate(0,key==='arrowup'?.061:-.061);}
        else if(!event.repeat&&key==='e'){event.preventDefault();use();}
        else if(!event.repeat&&key==='l'&&(view.lamp||view.charge)){event.preventDefault();act({type:'lamp'});}
        else if(!event.repeat&&key==='t'){event.preventDefault();act({type:'wait'});}
        else if(!event.repeat&&key==='q'&&view.decoys&&focus.current?.action.type==='move'&&!focus.current.blocked){event.preventDefault();act({type:'decoy',room:focus.current.action.room});}
      }} onKeyUp={event=>keys.current.delete(event.key.toLowerCase())}/>
    <div className="tc-nightglass-visor" aria-hidden="true"/><div className="tc-nightglass-crosshair" aria-hidden="true"/>
    <div className="tc-nightglass-prompt">
      {prompt?.blocked?<span>{prompt.label} · Locked</span>:prompt?.ready?<button type="button" onClick={use}>{prompt.label} <kbd aria-hidden="true">E</kbd></button>:prompt?<span>Approach · {prompt.label}</span>:null}
    </div>
    {!view.hiding?<div className="tc-nightglass-walk" aria-label="Touch movement">
      <button type="button" aria-label="Walk forward" {...hold('w')}>↑</button><button type="button" aria-label="Step left" {...hold('a')}>←</button>
      <button type="button" aria-label="Walk back" {...hold('s')}>↓</button><button type="button" aria-label="Step right" {...hold('d')}>→</button>
    </div>:null}
  </div>;
}
