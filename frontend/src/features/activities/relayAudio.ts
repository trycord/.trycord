import { useEffect, useRef, useState } from 'react';
import { useRelayPreference } from './RelayGameViewport';

type Cue='tag'|'confirm'|'step'|'jump'|'tick'|'finish';
type Part={hz:number;end:number;level:number;duration:number;at?:number;wave:OscillatorType};
const cues:Record<Cue,Part[]>={
  tag:[{hz:470,end:126,level:.24,duration:.095,wave:'triangle'},{hz:172,end:76,level:.20,duration:.11,wave:'sine'}],
  confirm:[{hz:660,end:748,level:.19,duration:.09,wave:'sine'},{hz:990,end:921,level:.16,duration:.14,at:.075,wave:'sine'}],
  step:[{hz:104,end:49,level:.14,duration:.085,wave:'triangle'}],
  jump:[{hz:128,end:237,level:.12,duration:.13,wave:'triangle'}],
  tick:[{hz:455,end:425,level:.16,duration:.09,wave:'sine'}],
  finish:[{hz:392,end:392,level:.16,duration:.19,wave:'sine'},{hz:523,end:524,level:.17,duration:.26,at:.13,wave:'sine'}],
};
const limits:Record<Cue,number>={tag:130,confirm:170,step:285,jump:220,tick:350,finish:700};
const gainKey='trycord.relay.audio-volume';

export class RelayAudio {
  private context:AudioContext|null=null;
  private bus:GainNode|null=null;
  private recent:Partial<Record<Cue,number>>={};
  private enabled:boolean;
  private volume:number;
  constructor(enabled:boolean,volume:number){this.enabled=enabled;this.volume=volume;}
  settings(enabled:boolean,volume:number){
    this.enabled=enabled;this.volume=volume;
    if(this.bus&&this.context)this.bus.gain.setTargetAtTime(enabled?volume:0,this.context.currentTime,.015);
  }
  unlock(cue?:Cue){
    if(!this.enabled||typeof AudioContext==='undefined')return;
    try {
      if(!this.context){
        const ctx=new AudioContext(),bus=ctx.createGain();
        bus.gain.value=this.volume;bus.connect(ctx.destination);
        this.context=ctx;this.bus=bus;
      }
      const active=this.context;
      if(active.state==='suspended')void active.resume().then(()=>{
        if(cue&&active===this.context)this.play(cue);
      },()=>{});
      else if(cue)this.play(cue);
    }catch{ /* audio is optional */ }
  }
  play(cue:Cue, at=performance.now()){
    const ctx=this.context,bus=this.bus;
    if(!this.enabled||!this.volume||!ctx||!bus||ctx.state!=='running'||document.visibilityState==='hidden')return;
    if(at-(this.recent[cue]??-Infinity)<limits[cue])return;
    this.recent[cue]=at;
    for(const part of cues[cue]){
      const oscillator=ctx.createOscillator(), envelope=ctx.createGain(), start=ctx.currentTime+(part.at??0), end=start+part.duration;
      oscillator.type=part.wave;oscillator.frequency.setValueAtTime(part.hz,start);
      oscillator.frequency.exponentialRampToValueAtTime(part.end,end);
      envelope.gain.setValueAtTime(.0001,start);envelope.gain.linearRampToValueAtTime(part.level,start+.012);
      envelope.gain.exponentialRampToValueAtTime(.0001,end);
      oscillator.connect(envelope);envelope.connect(bus);
      oscillator.onended=()=>{oscillator.disconnect();envelope.disconnect();};
      oscillator.start(start);oscillator.stop(end+.008);
    }
  }
  close(){
    const ctx=this.context;this.context=null;this.bus=null;
    if(ctx&&ctx.state!=='closed')void ctx.close().catch(()=>{});
  }
}

export function useRelayAudio(){
  const [enabled,setEnabled]=useRelayPreference('audio',true);
  const [volume,setVolume]=useState(()=>{
    try {const saved=localStorage.getItem(gainKey);if(saved!==null&&Number.isFinite(Number(saved)))return Math.min(1,Math.max(0,Number(saved)));}catch{/* optional */}
    return .30;
  });
  const result=useRef<RelayAudio|null>(null);
  if(!result.current)result.current=new RelayAudio(enabled,volume);
  const audio=result.current;
  useEffect(()=>()=>audio.close(),[audio]);
  const choose=(flag:boolean)=>{
    setEnabled(flag);audio.settings(flag,volume);
    if(flag)audio.unlock('confirm');
  };
  const adjust=(value:number)=>{
    setVolume(value);audio.settings(enabled,value);
    try{localStorage.setItem(gainKey,String(value));}catch{/* session only */}
  };
  return {audio,enabled,volume,choose,adjust};
}
