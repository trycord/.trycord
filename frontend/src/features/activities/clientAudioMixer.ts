export type ActivityAudioBus = 'effects' | 'environment';
type Tone = { start:number; end:number; peak:number; length:number; wave:OscillatorType; pan?:number };

export function activityAudioConstructor() {
  if(typeof window==='undefined')return undefined;
  return window.AudioContext ?? (window as Window & {webkitAudioContext?:typeof AudioContext}).webkitAudioContext;
}

// One local activity graph; never connects to or modifies the voice subsystem.
export function createClientAudioMixer(context:AudioContext, doc:Document, limit=8){
  const output=context.createGain();
  const buses={effects:context.createGain(),environment:context.createGain()};
  Object.values(buses).forEach(bus=>bus.connect(output));
  output.connect(context.destination);
  let disposed=false, volume=1;
  const voices=new Set<()=>void>();
  const stopAll=()=>{ for(const stop of voices)stop(); };
  function visibility(){
    output.gain.value=doc.hidden?0:volume;
    if(doc.hidden)stopAll();
  }
  doc.addEventListener('visibilitychange',visibility);
  visibility();
  function play(bus:ActivityAudioBus,tone:Tone){
    if(disposed||doc.hidden||context.state!=='running'||volume===0||voices.size>=limit)return false;
    const time=context.currentTime,osc=context.createOscillator(),gain=context.createGain();
    const panner=typeof context.createStereoPanner==='function'&&tone.pan!==undefined?context.createStereoPanner():null;
    osc.type=tone.wave;
    osc.frequency.setValueAtTime(tone.start,time);
    osc.frequency.exponentialRampToValueAtTime(tone.end,time+tone.length);
    gain.gain.setValueAtTime(.0001,time);
    gain.gain.exponentialRampToValueAtTime(tone.peak,time+Math.min(.08,tone.length/2));
    gain.gain.exponentialRampToValueAtTime(.0001,time+tone.length);
    if(panner){panner.pan.value=Math.min(.85,Math.max(-.85,tone.pan!));gain.connect(panner);panner.connect(buses[bus]);}
    else gain.connect(buses[bus]);
    osc.connect(gain);
    const release=()=>{
      if(!voices.delete(stop))return;
      osc.onended=null;osc.disconnect();gain.disconnect();panner?.disconnect();
    };
    const stop=()=>{try{osc.stop();}catch{/* Already ended. */}release();};
    voices.add(stop);osc.onended=release;
    try{osc.start(time);osc.stop(time+tone.length+.01);}catch{stop();return false;}
    return true;
  }
  return {
    context, play, stopAll,
    setVolume(value:number){if(disposed||!Number.isFinite(value))return;volume=Math.min(1,Math.max(0,value));visibility();},
    dispose(){
      if(disposed)return;disposed=true;
      doc.removeEventListener('visibilitychange',visibility);
      stopAll();Object.values(buses).forEach(bus=>bus.disconnect());output.disconnect();
      void context.close().catch(()=>{});
    },
  };
}
