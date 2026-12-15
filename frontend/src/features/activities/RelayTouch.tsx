import { useEffect, useRef, useState, type PointerEvent } from 'react';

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

export default function RelayTouch({change,tag,jump,leftHanded=false}:{
  change:(key:string,down:boolean)=>void;tag:()=>void;jump?:()=>void;leftHanded?:boolean;
}){
  const held=useRef(new Set<string>());
  const changeRef=useRef(change);
  useEffect(()=>{changeRef.current=change;},[change]);
  useEffect(()=>{
    const keys=held.current;
    return ()=>{keys.forEach(key=>changeRef.current(key,false));keys.clear();};
  },[]);
  const setKey=(key:string,down:boolean)=>{
    if(down)held.current.add(key);
    else if(!held.current.delete(key))return;
    change(key,down);
  };
  const movement=<div className="tc-relay-dpad" key="movement">
      {([['w','Forward','↑'],['a','Left','←'],['s','Back','↓'],['d','Right','→']] as const).map(([key,label,icon])=>
        <button key={key} type="button" className={'tc-relay-touch-btn tc-relay-'+key} aria-label={'Move '+label.toLowerCase()}
          onPointerDown={event=>{
            event.preventDefault();
            try{event.currentTarget.setPointerCapture?.(event.pointerId);}catch{ /* Release on leave when capture is unavailable. */ }
            setKey(key,true);
          }}
          onPointerUp={()=>setKey(key,false)} onPointerCancel={()=>setKey(key,false)}
          onPointerLeave={event=>{if(!event.currentTarget.hasPointerCapture?.(event.pointerId))setKey(key,false);}}
          onLostPointerCapture={()=>setKey(key,false)}
          onKeyDown={event=>{if(event.key===' '||event.key==='Enter'){event.preventDefault();setKey(key,true);}}}
          onKeyUp={event=>{if(event.key===' '||event.key==='Enter'){event.preventDefault();setKey(key,false);}}}
          onBlur={()=>setKey(key,false)}>{icon}</button>)}
    </div>;
  const actions=<div className="tc-relay-touch-actions" key="actions">
      {jump?<button className="tc-relay-touch-btn" type="button" onPointerDown={event=>event.preventDefault()} onClick={jump}>Jump</button>:null}
      <button className="tc-relay-touch-btn" type="button" onPointerDown={event=>event.preventDefault()} onClick={tag}>Fire</button>
    </div>;
  return <div className="tc-relay-touch" data-handedness={leftHanded?'left':'right'}>
    {leftHanded?[actions,movement]:[movement,actions]}
  </div>;
}
