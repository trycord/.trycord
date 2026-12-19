export type ResonanceVector=Readonly<{x:number;y:number;z:number}>;
export type ResonanceListener=Readonly<{
  position:ResonanceVector;forward:ResonanceVector;up?:ResonanceVector;
}>;
export type ResonanceRange=Readonly<{referenceDistance?:number;maxDistance?:number;rolloff?:number}>;
export type ResonanceBufferRequest=ResonanceRange&Readonly<{
  buffer:AudioBuffer;position:ResonanceVector;gain?:number;startAt?:number;offset?:number;
}>;
export type ResonanceVoice=Readonly<{
  readonly active:boolean;
  setPosition(position:ResonanceVector):boolean;
  stop():void;
}>;
type Visibility=Pick<Document,'hidden'|'addEventListener'|'removeEventListener'>;
export type ResonanceOptions=Readonly<{
  destination?:AudioNode;visibility?:Visibility;maxVoices?:number;volume?:number;
}>;

const f=(v:number|undefined,fallback:number,min:number,max:number)=>
  v!==undefined&&Number.isFinite(v)?Math.min(max,Math.max(min,v)):fallback;
const valid=(v:ResonanceVector)=>Number.isFinite(v.x)&&Number.isFinite(v.y)&&Number.isFinite(v.z)&&
  Math.max(Math.abs(v.x),Math.abs(v.y),Math.abs(v.z))<1e7;
const cross=(a:ResonanceVector,b:ResonanceVector):ResonanceVector=>({
  x:a.y*b.z-a.z*b.y,y:a.z*b.x-a.x*b.z,z:a.x*b.y-a.y*b.x,
});
function unit(v:ResonanceVector){
  if(!valid(v))return null;
  const length=Math.hypot(v.x,v.y,v.z);
  return length>1e-8?{x:v.x/length,y:v.y/length,z:v.z/length}:null;
}
export function normalizeResonanceListener(listener:ResonanceListener){
  if(!valid(listener.position))return null;
  const forward=unit(listener.forward),up=unit(listener.up??{x:0,y:1,z:0});
  if(!up||!forward)return null;
  const right=unit(cross(forward,up));
  return right?{position:{...listener.position},forward,right}:null;
}
type Basis=NonNullable<ReturnType<typeof normalizeResonanceListener>>;

function range(options:ResonanceRange){
  const referenceDistance=f(options.referenceDistance,2,.02,100_000);
  return {referenceDistance,maxDistance:f(options.maxDistance,Math.max(referenceDistance,56),referenceDistance,100_000),
    rolloff:f(options.rolloff,1,0,8)};
}
type Range=ReturnType<typeof range>;

function spatial(basis:Basis,position:ResonanceVector,options:Range){
  const dx=position.x-basis.position.x,dy=position.y-basis.position.y,dz=position.z-basis.position.z;
  const distance=Math.hypot(dx,dy,dz);
  const side=dx*basis.right.x+dy*basis.right.y+dz*basis.right.z;
  const front=dx*basis.forward.x+dy*basis.forward.y+dz*basis.forward.z;
  const lateral=Math.hypot(side,front);
  const pan=lateral<1e-6?0:Math.min(1,Math.max(-1,side/lateral));
  if(distance>=options.maxDistance)return {pan,gain:0,distance};
  // The range edge has a short smooth falloff in addition to the inverse
  // curve, preventing a hard click when a source crosses the audible range.
  const taper=Math.max(0,Math.min(1,(options.maxDistance-distance)/(options.maxDistance*.2)));
  const falloff=1/(1+Math.max(0,distance/options.referenceDistance-1)*options.rolloff);
  return {pan,gain:falloff*taper*taper*(3-2*taper),distance};
}
export function aetherResonanceSpatialValues(listener:ResonanceListener,position:ResonanceVector,options:ResonanceRange={}){
  const basis=normalizeResonanceListener(listener);
  return basis&&valid(position)?spatial(basis,position,range(options)):null;
}

type LiveVoice={
  source:AudioBufferSourceNode;level:GainNode;panner:StereoPannerNode;position:ResonanceVector;range:Range;gain:number;
  active:boolean;
};

const DEFAULT_LISTENER={position:{x:0,y:0,z:0},forward:{x:0,y:0,z:-1}} as const;
const ATTACK=.012;

/**
 * An optional scene-local Web Audio graph. The owner provides the context
 * (including its user-gesture resume policy) and keeps ownership on disposal.
 * We never alter the native context AudioListener or the Trycord voice graph.
 */
export function mountAetherResonance(context:BaseAudioContext,options:ResonanceOptions={}){
  const destination=options.destination??context.destination;
  const doc=options.visibility;
  const cap=Math.floor(f(options.maxVoices,12,1,32));
  const output=context.createGain();
  const voices=new Set<LiveVoice>();
  let volume=f(options.volume,1,0,1),disposed=false,basis=normalizeResonanceListener(DEFAULT_LISTENER)!;
  output.gain.value=doc?.hidden?0:volume;
  output.connect(destination);
  function release(voice:LiveVoice){
    if(!voice.active)return;
    voice.active=false;voices.delete(voice);voice.source.onended=null;
    voice.source.disconnect();voice.level.disconnect();voice.panner.disconnect();
  }
  function stop(voice:LiveVoice){
    if(!voice.active)return;
    try{voice.source.stop();}catch{/* The platform may already have ended the source. */}
    release(voice);
  }
  function stopAll(){for(const voice of voices)stop(voice);}
  function sync(voice:LiveVoice,instant=false){
    const value=spatial(basis,voice.position,voice.range),now=context.currentTime;
    for(const [param,target] of [[voice.level.gain,value.gain*voice.gain],[voice.panner.pan,value.pan]] as const){
      param.cancelScheduledValues(now);
      if(instant)param.setValueAtTime(target,now);
      else param.setTargetAtTime(target,now,ATTACK);
    }
  }
  function visibility(){
    if(doc?.hidden){output.gain.value=0;stopAll();}
    else output.gain.value=volume;
  }
  doc?.addEventListener('visibilitychange',visibility);
  return {
    maxVoices:cap,get count(){return voices.size;},
    setListener(next:ResonanceListener){
      if(disposed)return false;
      const normalized=normalizeResonanceListener(next);
      if(!normalized)return false;
      basis=normalized;for(const voice of voices)sync(voice);
      return true;
    },
    setVolume(value:number){
      if(disposed||!Number.isFinite(value))return;
      volume=f(value,volume,0,1);visibility();
    },
    playBuffer(request:ResonanceBufferRequest):ResonanceVoice|null{
      if(disposed||doc?.hidden||volume===0||voices.size>=cap||context.state==='closed'||!valid(request.position)||
        !(request.buffer?.duration>0)||request.buffer.numberOfChannels>2||typeof context.createStereoPanner!=='function')return null;
      const now=context.currentTime;
      const at=f(request.startAt,now,now,now+2),offset=f(request.offset,0,0,request.buffer.duration);
      if(offset>=request.buffer.duration)return null;
      const source=context.createBufferSource(),level=context.createGain(),panner=context.createStereoPanner();
      const voice:LiveVoice={source,level,panner,position:{...request.position},range:range(request),gain:f(request.gain,.82,0,1),active:true};
      try{
        source.buffer=request.buffer;
        // A spatial emitter is a point. Downmix stereo source buffers before
        // spatialization rather than sliding their existing channel balance.
        level.channelCountMode='explicit';level.channelCount=1;level.channelInterpretation='speakers';
        source.connect(level);level.connect(panner);panner.connect(output);
        sync(voice,true);
        voices.add(voice);source.onended=()=>release(voice);
        source.start(at,offset);
      }catch{stop(voice);return null;}
      return {
        get active(){return voice.active;},
        setPosition(position:ResonanceVector){
          if(!voice.active||!valid(position))return false;
          voice.position={...position};sync(voice);return true;
        },
        stop(){stop(voice);},
      };
    },
    stopAll,
    dispose(){
      if(disposed)return;
      disposed=true;doc?.removeEventListener('visibilitychange',visibility);
      stopAll();output.disconnect();
    },
  };
}
