import { useEffect, useState, type RefObject } from 'react';

export type RelayQuality='balanced'|'performance';
const storageKey='trycord.relay.graphics';

export function renderSize(quality:RelayQuality){
  return quality==='balanced'?{width:640,height:360}:{width:480,height:270};
}

export function useRelayResolution(canvas:RefObject<HTMLCanvasElement|null>,quality:RelayQuality){
  const [aspect,setAspect]=useState(16/9);
  useEffect(()=>{
    const box=canvas.current?.parentElement;
    if(!box||typeof ResizeObserver==='undefined')return;
    const update=()=>{
      if(box.clientWidth&&box.clientHeight){
        const next=Math.max(.6,Math.min(4,box.clientWidth/box.clientHeight));
        setAspect(prev=>Math.abs(prev-next)<.015?prev:next);
      }
    };
    const observer=new ResizeObserver(update);
    observer.observe(box);update();
    return ()=>observer.disconnect();
  },[canvas]);
  const preset=renderSize(quality), pixels=preset.width*preset.height;
  const width=Math.round(Math.sqrt(pixels*aspect));
  return {width,height:Math.round(width/aspect)};
}

export function useRelayGraphics(){
  const [quality,setQuality]=useState<RelayQuality>(()=>{
    try {
      const current=localStorage.getItem(storageKey);
      if(current==='balanced'||current==='performance')return current;
    } catch { /* still allow an in-memory preference */ }
    return window.matchMedia('(pointer: coarse)').matches?'performance':'balanced';
  });
  const choose=(value:RelayQuality)=>{
    setQuality(value);
    try {localStorage.setItem(storageKey,value);}catch { /* unavailable */ }
  };
  return [quality,choose] as const;
}

export default function RelayGraphics({value,onChange}:{value:RelayQuality;onChange:(value:RelayQuality)=>void}){
  return <label className="tc-relay-tagger">Graphics
    <select className="ui-input" value={value} onChange={event=>{
      const value=event.currentTarget.value;
      if(value==='balanced'||value==='performance')onChange(value);
    }}>
      <option value="balanced">Balanced</option>
      <option value="performance">Performance</option>
    </select>
  </label>;
}
