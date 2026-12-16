import { useEffect, useRef, useState, type PointerEvent } from 'react';
import './relay-touch.css';

type InputMode = 'touch' | 'mouse';
const coarsePrimary = '(pointer: coarse)';
const finePointer = '(any-pointer: fine)';
const portraitQuery = '(orientation: portrait)';

function initialInput(coarse: boolean, fine: boolean, touchPoints: number): InputMode {
  return coarse || (touchPoints > 0 && !fine) ? 'touch' : 'mouse';
}

export function useRelayTouch() {
  const read = () => ({
    touch: initialInput(!!window.matchMedia?.(coarsePrimary).matches,
      !!window.matchMedia?.(finePointer).matches, navigator.maxTouchPoints ?? 0) === 'touch',
    portrait: window.matchMedia?.(portraitQuery).matches ?? window.innerHeight > window.innerWidth,
  });
  const [capability,setCapability] = useState(read);
  const [latest,setLatest] = useState<InputMode|null>(null);
  useEffect(()=>{
    const queries=[coarsePrimary,finePointer,portraitQuery].map(query=>window.matchMedia?.(query));
    const update=()=>setCapability(read());
    const pointerDown=(event: globalThis.PointerEvent)=>{
      if(!(event.target instanceof Element) ||
        !event.target.closest('[data-game-viewport], [data-relay-input]'))return;
      if(event.pointerType==='touch'||event.pointerType==='pen')setLatest('touch');
      if(event.pointerType==='mouse')setLatest('mouse');
    };
    queries.forEach(query=>query?.addEventListener?.('change',update));
    window.addEventListener('resize',update);
    window.addEventListener('pointerdown',pointerDown,true);
    return ()=>{
      queries.forEach(query=>query?.removeEventListener?.('change',update));
      window.removeEventListener('resize',update);
      window.removeEventListener('pointerdown',pointerDown,true);
    };
  },[]);
  const touch=latest===null ? capability.touch : latest==='touch';
  return {touch,portrait:capability.portrait,locked:touch&&capability.portrait};
}

export function LandscapePrompt(){
  return <div className="tc-relay-landscape" role="status">
    Rotate your phone to landscape to play.

  </div>;
}

export const isRelayTap=(distance:number,elapsed:number)=>distance<=9&&elapsed<=260;

export function useTouchLook(look:(dx:number,dy:number)=>void,tap?:()=>void) {
  const pointer=useRef<{id:number;x:number;y:number;startX:number;startY:number;at:number;drag:boolean}|null>(null);
  const release=(event:PointerEvent<HTMLCanvasElement>,allowTap:boolean)=>{
    const start=pointer.current;
    if(start?.id!==event.pointerId)return;
    pointer.current=null;
    if(allowTap&&!start.drag){
      const distance=Math.hypot(event.clientX-start.startX,event.clientY-start.startY);
      if(isRelayTap(distance,performance.now()-start.at))tap?.();
    }
  };
  return {
    onPointerDown(event:PointerEvent<HTMLCanvasElement>){
      if(event.pointerType==='mouse')return false;
      if(pointer.current)return true;
      event.preventDefault();
      pointer.current={id:event.pointerId,x:event.clientX,y:event.clientY,startX:event.clientX,startY:event.clientY,at:performance.now(),drag:false};
      event.currentTarget.focus({preventScroll:true});
      try{event.currentTarget.setPointerCapture?.(event.pointerId);}catch{ /* WebViews can cancel a captured pointer. */ }
      return true;
    },
    onPointerMove(event:PointerEvent<HTMLCanvasElement>){
      const last=pointer.current;if(!last||last.id!==event.pointerId)return;
      const x=event.clientX,y=event.clientY;
      if(last.drag||Math.hypot(x-last.startX,y-last.startY)>9){
        look(x-last.x,y-last.y);last.drag=true;
      }
      last.x=x;last.y=y;
    },
    onPointerUp(event:PointerEvent<HTMLCanvasElement>){release(event,true);},
    onPointerCancel(event:PointerEvent<HTMLCanvasElement>){release(event,false);},
    onPointerLeave(event:PointerEvent<HTMLCanvasElement>){if(!event.currentTarget.hasPointerCapture?.(event.pointerId))release(event,false);},
    onLostPointerCapture(event:PointerEvent<HTMLCanvasElement>){release(event,false);},
  };
}

export function RelayTouchLayout({ leftHanded, onChange }: { leftHanded:boolean; onChange:(next:boolean)=>void }) {
  return <label className="tc-game-setting-toggle">
    <input type="checkbox" checked={leftHanded} onChange={event=>onChange(event.currentTarget.checked)} />
    Left-handed touch controls
  </label>;
}

export type TouchAxes = { right: number; forward: number };
export const neutralTouch:TouchAxes = {right:0,forward:0};

export function relayStickVector(dx:number, dy:number, radius:number):TouchAxes {
  const d=Math.hypot(dx,dy);
  if(!Number.isFinite(d)||!Number.isFinite(radius)||radius<=0||d<=radius*.16)return neutralTouch;
  const scale=Math.min(1,(d/radius-.16)/.84)/d;
  return {right:dx*scale||0,forward:-dy*scale||0};
}

export function relayMoveAxes(keys:ReadonlySet<string>,stick:TouchAxes):TouchAxes {
  const right=Number(keys.has('d'))-Number(keys.has('a'));
  const forward=Number(keys.has('w'))-Number(keys.has('s'));
  return right||forward?{right,forward}:stick;
}

export default function RelayTouch({move,tag,jump,leftHanded=false}:{
  move:(axis:TouchAxes)=>void;tag:()=>void;jump?:()=>void;leftHanded?:boolean;
}){
  const active=useRef<{ id:number; x:number; y:number; radius:number }|null>(null);
  const moveRef=useRef(move);
  const [offset,setOffset]=useState(neutralTouch);
  useEffect(()=>{moveRef.current=move;},[move]);
  const stop=(id?:number)=>{
    if(!active.current||(id!==undefined&&active.current.id!==id))return;
    active.current=null;setOffset(neutralTouch);moveRef.current(neutralTouch);
  };
  useEffect(()=>{
    const reset=()=>stop();
    const hidden=()=>{if(document.visibilityState!=='visible')reset();};
    window.addEventListener('blur',reset);
    document.addEventListener('visibilitychange',hidden);
    return ()=>{
      window.removeEventListener('blur',reset);
      document.removeEventListener('visibilitychange',hidden);
      if(active.current){active.current=null;moveRef.current(neutralTouch);}
    };
  },[leftHanded]);
  const movement=<div key="movement" role="group" aria-label="Movement thumbstick"
    className="tc-relay-stick" data-active={offset!==neutralTouch}
    onPointerDown={event=>{
      if(event.pointerType==='mouse'||active.current)return;
      event.preventDefault();
      const bounds=event.currentTarget.getBoundingClientRect();
      active.current={id:event.pointerId,x:event.clientX,y:event.clientY,radius:Math.min(bounds.width,bounds.height)*.36};
      try{event.currentTarget.setPointerCapture?.(event.pointerId);}catch{ /* Release on leave if capture is unavailable. */ }
    }}
    onPointerMove={event=>{
      const a=active.current;
      if(!a||event.pointerId!==a.id)return;
      const axes=relayStickVector(event.clientX-a.x,event.clientY-a.y,a.radius);
      setOffset(axes);moveRef.current(axes);
    }}
    onPointerUp={event=>stop(event.pointerId)} onPointerCancel={event=>stop(event.pointerId)}
    onPointerLeave={event=>{if(!event.currentTarget.hasPointerCapture?.(event.pointerId))stop(event.pointerId);}}
    onLostPointerCapture={event=>stop(event.pointerId)}>
    <div aria-hidden="true" className="tc-relay-stick-knob" style={{
      translate:`${offset.right*78}% ${offset.forward*-78}%`,
    }}/>
  </div>;
  const actions=<div className="tc-relay-touch-actions" key="actions">
      {jump?<button className="tc-relay-touch-btn" type="button" onPointerDown={event=>event.preventDefault()} onClick={jump}>Jump</button>:null}
      <button className="tc-relay-touch-btn" type="button" onPointerDown={event=>event.preventDefault()} onClick={tag}>Fire</button>
    </div>;
  return <div className="tc-relay-touch" data-handedness={leftHanded?'left':'right'}>
    {leftHanded?[actions,movement]:[movement,actions]}
  </div>;
}
