import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { Button } from '../../ui/primitives';

export function useRelayTouch() {
  const match=()=>({touch:window.matchMedia('(pointer: coarse)').matches, portrait:window.matchMedia('(orientation: portrait)').matches});
  const [view,setView]=useState(match);
  useEffect(()=>{
    const update=()=>setView(match());
    addEventListener('resize',update);
    return ()=>removeEventListener('resize',update);
  },[]);
  return {...view,locked:view.touch&&view.portrait};
}

export function LandscapePrompt(){
  return <div className="tc-relay-landscape" role="status">
    Rotate your phone to landscape to play.
    {typeof document.documentElement.requestFullscreen==='function'?<Button tone="quiet" onClick={async()=>{
      try{
        await document.documentElement.requestFullscreen();
        const orientation=screen.orientation as ScreenOrientation&{lock?:(value:string)=>Promise<void>};
        await orientation?.lock?.('landscape');
      }catch{ /* The manual rotate prompt remains visible. */ }
    }}>Try fullscreen</Button>:null}
  </div>;
}

export function useTouchLook(look:(dx:number,dy:number)=>void) {
  const pointer=useRef<{id:number;x:number;y:number}|null>(null);
  return {
    onPointerDown(event:PointerEvent<HTMLCanvasElement>){
      if(event.pointerType==='mouse'||pointer.current)return false;
      pointer.current={id:event.pointerId,x:event.clientX,y:event.clientY};
      event.currentTarget.focus({preventScroll:true});
      event.currentTarget.setPointerCapture(event.pointerId);
      return true;
    },
    onPointerMove(event:PointerEvent<HTMLCanvasElement>){
      const last=pointer.current;if(!last||last.id!==event.pointerId)return;
      look(event.clientX-last.x,event.clientY-last.y);
      pointer.current={id:last.id,x:event.clientX,y:event.clientY};
    },
    onLostPointerCapture(event:PointerEvent<HTMLCanvasElement>){
      if(pointer.current?.id===event.pointerId)pointer.current=null;
    },
  };
}

export default function RelayTouch({change,tag,jump}:{change:(key:string,down:boolean)=>void;tag:()=>void;jump?:()=>void}){
  return <div className="tc-relay-touch">
    <div className="tc-relay-dpad">
      {([['w','Forward','↑'],['a','Left','←'],['s','Back','↓'],['d','Right','→']] as const).map(([key,label,icon])=>
        <button key={key} type="button" className={'tc-relay-touch-btn tc-relay-'+key} aria-label={'Move '+label.toLowerCase()}
          onPointerDown={event=>{event.preventDefault();event.currentTarget.setPointerCapture(event.pointerId);change(key,true);}}
          onPointerUp={()=>change(key,false)} onPointerCancel={()=>change(key,false)}
          onLostPointerCapture={()=>change(key,false)}
          onKeyDown={event=>{if(event.key===' '||event.key==='Enter'){event.preventDefault();change(key,true);}}}
          onKeyUp={event=>{if(event.key===' '||event.key==='Enter'){event.preventDefault();change(key,false);}}}
          onBlur={()=>change(key,false)}>{icon}</button>)}
    </div>
    <div className="tc-relay-touch-actions">
      {jump?<button className="tc-relay-touch-btn" type="button" onPointerDown={event=>event.preventDefault()} onClick={jump}>Jump</button>:null}
      <button className="tc-relay-touch-btn" type="button" onPointerDown={event=>event.preventDefault()} onClick={tag}>Tag</button>
    </div>
  </div>;
}
