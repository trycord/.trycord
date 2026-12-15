import {useEffect,useRef,useState} from 'react';
import type {Report} from '../../../../backend/src/services/activities/blackout/scenario.mjs';

export function spindleCue(report:readonly Report[]){
  if(report.some(event=>event.code==='spindleWarning'))return 'wind';
  if(report.some(event=>event.code==='spindleMuffled'))return 'muffled';
  if(report.some(event=>event.code==='spindleHum'))return 'hum';
  return null;
}
const tones={
  wind:{start:58,end:91,peak:.047,length:.29},
  muffled:{start:76,end:68,peak:.018,length:.29},
  hum:{start:86,end:73,peak:.048,length:.38},
  movement:{start:138,end:58,peak:.022,length:.24},
};
const constructor=()=>typeof window==='undefined'?undefined:window.AudioContext
  ??(window as Window&{webkitAudioContext?:typeof AudioContext}).webkitAudioContext;

export function useBlackoutSpindleAudio(){
  const engine=useRef<AudioContext|null>(null);
  const lastCue=useRef(-1);
  const [enabled,setEnabled]=useState(false);
  useEffect(()=>()=>{const ctx=engine.current;engine.current=null;void ctx?.close().catch(()=>{});},[]);
  const toggle=async()=>{
    if(engine.current){
      const ctx=engine.current;engine.current=null;setEnabled(false);void ctx.close().catch(()=>{});return;
    }
    const Constructor=constructor();
    if(!Constructor)return;
    let ctx:AudioContext|null=null;
    try{
      ctx=new Constructor();
      engine.current=ctx;
      lastCue.current=-1;
      await ctx.resume();
      if(engine.current!==ctx)return;
      if(ctx.state==='running'){setEnabled(true);return;}
    }catch{/* Text cues remain available. */}
    if(engine.current===ctx){engine.current=null;setEnabled(false);void ctx?.close().catch(()=>{});}
  };
  function play(report:readonly Report[],heard?:{pan:number}){
    const ctx=engine.current;
    const cue=spindleCue(report)??(heard?'movement':null);
    if(!cue||!ctx||ctx.state!=='running'||document.hidden)return;
    const start=ctx.currentTime;
    if(start-lastCue.current<.12)return;
    lastCue.current=start;
    const tone=tones[cue],osc=ctx.createOscillator(),gain=ctx.createGain();
    osc.type=cue==='wind'?'triangle':'sine';
    osc.frequency.setValueAtTime(tone.start,start);
    osc.frequency.exponentialRampToValueAtTime(tone.end,start+tone.length);
    gain.gain.setValueAtTime(.0001,start);
    gain.gain.exponentialRampToValueAtTime(tone.peak,start+.08);
    gain.gain.exponentialRampToValueAtTime(.0001,start+tone.length);
    const panner=typeof ctx.createStereoPanner==='function'&&heard?ctx.createStereoPanner():null;
    if(panner){panner.pan.value=Math.min(.85,Math.max(-.85,heard!.pan));gain.connect(panner);panner.connect(ctx.destination);}
    else gain.connect(ctx.destination);
    osc.connect(gain);
    osc.onended=()=>{osc.disconnect();gain.disconnect();panner?.disconnect();};
    osc.start(start);osc.stop(start+tone.length+.01);
  }
  return {available:!!constructor(),enabled,toggle,play};
}
