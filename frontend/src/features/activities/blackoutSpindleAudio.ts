import {useEffect,useRef,useState} from 'react';
import {activityAudioConstructor,createClientAudioMixer} from './clientAudioMixer';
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
export function useBlackoutSpindleAudio(active=true){
  const engine=useRef<ReturnType<typeof createClientAudioMixer>|null>(null);
  const lastCue=useRef(-1);
  const [enabled,setEnabled]=useState(false);
  const [volume,setVolume]=useState(()=>{
    try {const saved=localStorage.getItem('trycord.blackout.volume'); const value=Number(saved);
      return saved!==null&&Number.isFinite(value)?Math.min(1,Math.max(0,value)):1;
    } catch {return 1;}
  });
  const volumeRef=useRef(volume); volumeRef.current=volume;
  const dispose=()=>{const mixer=engine.current;engine.current=null;mixer?.dispose();};
  useEffect(()=>()=>{dispose();},[]);
  useEffect(()=>{if(!active){dispose();setEnabled(false);}},[active]);
  const toggle=async()=>{
    if(engine.current){dispose();setEnabled(false);return;}
    const Constructor=activityAudioConstructor();
    if(!Constructor||!active)return;
    let ctx:AudioContext|null=null,mixer:ReturnType<typeof createClientAudioMixer>|null=null;
    try{
      ctx=new Constructor();
      mixer=createClientAudioMixer(ctx,document);
      engine.current=mixer;lastCue.current=-1;
      mixer.setVolume(volumeRef.current);
      await ctx.resume();
      if(engine.current!==mixer)return;
      if(ctx.state==='running'){setEnabled(true);return;}
    }catch{/* Text cues remain available. */}
    if(engine.current===mixer){dispose();setEnabled(false);}
    if(!mixer)void ctx?.close().catch(()=>{});
  };
  function adjustVolume(value:number){
    if(!Number.isFinite(value))return;
    const next=Math.min(1,Math.max(0,value));
    setVolume(next);engine.current?.setVolume(next);
    try {localStorage.setItem('trycord.blackout.volume',String(next));}catch{/* Session volume still applies. */}
  }
  function play(report:readonly Report[],heard?:{pan:number}){
    const mixer=engine.current;
    const cue=spindleCue(report)??(heard?'movement':null);
    if(!cue||!mixer||!active)return;
    const now=mixer.context.currentTime;
    if(now-lastCue.current<.12)return;
    if(mixer.play(cue==='hum'?'environment':'effects',{
      ...tones[cue],wave:cue==='wind'?'triangle':'sine',pan:heard?.pan,
    }))lastCue.current=now;
  }
  return {available:!!activityAudioConstructor(),enabled,toggle,play,volume,adjustVolume};
}
