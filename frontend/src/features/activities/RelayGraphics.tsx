import { useEffect, useState, type RefObject } from 'react';

const presets={
  potato:{name:'Potato',width:320,height:180,details:0,robotRange:0},
  performance:{name:'Low',width:480,height:270,details:1,robotRange:0},
  balanced:{name:'Medium',width:640,height:360,details:2,robotRange:9},
  high:{name:'High',width:800,height:450,details:3,robotRange:12},
  ultra:{name:'Ultra',width:960,height:540,details:4,robotRange:16},
} as const;
export type RelayQuality=keyof typeof presets;
const storageKey='trycord.relay.graphics';
const isQuality=(v:unknown):v is RelayQuality=>typeof v==='string'&&Object.hasOwn(presets,v);

export function renderSize(quality:RelayQuality){
  const {width,height}=presets[quality];
  return {width,height};
}
export function graphicsProfile(quality:RelayQuality|undefined){return presets[quality??'balanced'];}

export function useRelayResolution(canvas:RefObject<HTMLCanvasElement|null>,quality:RelayQuality,scale=1){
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
  const preset=renderSize(quality), pixels=preset.width*preset.height*scale*scale;
  const width=Math.round(Math.sqrt(pixels*aspect));
  return {width,height:Math.round(width/aspect)};
}

export function useRelayGraphics(){
  const [quality,setQuality]=useState<RelayQuality>(()=>{
    try {
      const current=localStorage.getItem(storageKey);
      if(isQuality(current))return current;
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
      if(isQuality(value))onChange(value);
    }}>
      {Object.entries(presets).map(([id,preset])=><option key={id} value={id}>{preset.name}</option>)}
    </select>
  </label>;
}
