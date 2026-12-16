import {useEffect,useRef,useState} from 'react';
import {activityAudioConstructor,createClientAudioMixer} from './clientAudioMixer';

const tones={
  containment:{
    turn:{start:280,end:346,peak:.027,length:.21,wave:'sine'},
    win:{start:348,end:524,peak:.035,length:.36,wave:'sine'},
    loss:{start:264,end:156,peak:.03,length:.31,wave:'triangle'},
  },
  sovereign:{
    turn:{start:218,end:260,peak:.028,length:.24,wave:'triangle'},
    win:{start:330,end:496,peak:.035,length:.36,wave:'sine'},
    loss:{start:244,end:145,peak:.03,length:.32,wave:'triangle'},
  },
} as const;

// Presentation only. Calling play never changes a turn or its result.
export function useClientTurnAudio(game:keyof typeof tones, active:boolean){
  const mixer=useRef<ReturnType<typeof createClientAudioMixer>|null>(null);
  const last=useRef(-Infinity);
  const [enabled,setEnabled]=useState(false);
  const close=()=>{const current=mixer.current;mixer.current=null;current?.dispose();};
  useEffect(()=>()=>{close();},[]);
  useEffect(()=>{if(!active){close();setEnabled(false);}},[active]);
  async function toggle(){
    if(mixer.current){close();setEnabled(false);return;}
    const Constructor=activityAudioConstructor();
    if(!active||!Constructor)return;
    let context:AudioContext|undefined, created:ReturnType<typeof createClientAudioMixer>|undefined;
    try{
      context=new Constructor();
      created=createClientAudioMixer(context,document,3);
      mixer.current=created;last.current=-Infinity;
      await context.resume();
      if(mixer.current!==created)return;
      if(context.state==='running'){setEnabled(true);return;}
    }catch{/* The accessible visual status remains available. */}
    if(created&&mixer.current===created)close();
    if(!created)void context?.close().catch(()=>{});
  }
  function play(outcome:'turn'|'win'|'loss'){
    const current=mixer.current;
    if(!current||!active||current.context.currentTime-last.current<.12)return;
    if(current.play('effects',tones[game][outcome]))last.current=current.context.currentTime;
  }
  return {available:!!activityAudioConstructor(),enabled,toggle,play};
}

export function ActivitySoundToggle({audio}:{audio:ReturnType<typeof useClientTurnAudio>}){
  return audio.available?<button type="button" aria-pressed={audio.enabled} onClick={()=>void audio.toggle()}>Game sound</button>:null;
}
