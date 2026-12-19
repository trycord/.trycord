import {shortestAetherArc} from './clientAngleTransition';

export type AetherMotionLoop={distancePerCycle:number;frames:number;initialPhase?:number};
export type AetherMotionSample=Readonly<{phase:number;frame:number;nextFrame:number;blend:number}>;

const TAU=Math.PI*2;
const wrap=(value:number)=>{
  const fraction=value%1;
  return fraction<0?Math.min(fraction+1,1-Number.EPSILON/2):fraction||0;
};
const finite=(value:number|undefined,fallback:number)=>typeof value==='number'&&Number.isFinite(value)?value:fallback;

/** Presentation phases for repeating authored mesh/texture frames, tread
 * patterns and gauges. This does not advance physics or play an animation. */
export function createAetherMotionPhase({distancePerCycle,frames,initialPhase}:AetherMotionLoop) {
  if(!Number.isFinite(distancePerCycle)||distancePerCycle<=0)
    throw new RangeError('Motion distance per cycle must be positive and finite');
  if(!Number.isInteger(frames)||frames<1||frames>1024)
    throw new RangeError('Motion requires 1–1,024 indexed frames');
  const start=wrap(finite(initialPhase,0));
  let phase=start;
  function sample():AetherMotionSample{
    const index=phase*frames,frame=Math.min(frames-1,Math.floor(index));
    return {phase,frame,nextFrame:(frame+1)%frames,blend:Math.max(0,Math.min(1,index-frame))};
  }
  return {
    sample,
    /** Input is signed displacement during this active frame, not velocity or
     * an absolute odometer. An inactive frame consumes no displacement. */
    advance(distance:number,active=true){
      if(active&&Number.isFinite(distance)){
        // Reduce large displacement in distance units before dividing, so
        // travel won't overflow when the cycle is tiny.
        const cycles=(distance%distancePerCycle)/distancePerCycle;
        phase=wrap(phase+cycles);
      }
      return sample();
    },
    reset(value=start){phase=wrap(finite(value,start));return sample();},
  };
}

/** For callers with a signed, cumulative distance source. First sample,
 * hidden frames, resynchronizations and implausible deltas only rebase the
 * source, preserving the visible indexed frame. */
export function createAetherDistanceMotion(options:AetherMotionLoop & {maxDelta?:number}) {
  const phase=createAetherMotionPhase(options);
  const ceiling=options.maxDelta??Math.min(Number.MAX_VALUE,options.distancePerCycle*2);
  if(!Number.isFinite(ceiling)||ceiling<=0)throw new RangeError('Motion maximum delta must be positive and finite');
  let previous:number|null=null;
  return {
    sample:phase.sample,
    pause(){previous=null;},
    advance(distance:number,active=true){
      if(!active||!Number.isFinite(distance)){previous=null;return phase.sample();}
      const baseline=previous;
      previous=distance;
      if(baseline===null)return phase.sample();
      const delta=distance-baseline;
      if(Math.abs(delta)>ceiling)return phase.sample();
      return phase.advance(delta);
    },
    reset(value?:number){previous=null;return phase.reset(value);},
  };
}

/** Use effective radius in the same units as the motion input. This is the
 * presentation circumference; it does not compute wheel traction or slip. */
export function aetherWheelDistancePerCycle(radius:number){
  const cycle=radius*TAU;
  if(!Number.isFinite(cycle)||cycle<=0)throw new RangeError('Wheel radius must yield a positive finite circumference');
  return cycle;
}

/** One time-bounded exponential step along the shortest angular arc. The
 * half-life is the time to close half the angular error. Hidden/hitch time is
 * never used as more than 100ms of smoothing. */
export function smoothAetherAngle(current:number,target:number,dtSeconds:number,halfLifeSeconds:number){
  const from=shortestAetherArc(finite(current,0));
  if(!Number.isFinite(target)||!Number.isFinite(dtSeconds)||dtSeconds<=0||
    !Number.isFinite(halfLifeSeconds)||halfLifeSeconds<=0)return from;
  const delta=shortestAetherArc(shortestAetherArc(target)-from);
  const blend=-Math.expm1(-Math.LN2*Math.min(.10,dtSeconds)/halfLifeSeconds);
  return shortestAetherArc(from+delta*blend);
}
