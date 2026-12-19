import type { AetherParticleVector } from './clientParticleCore';

export type AetherFluxRibbonOptions=Readonly<{
  maxSamples?:number;duration?:number;minDistance?:number;maxSegment?:number;
  width?:number;color?:number;reducedMotion?:boolean;
}>;
export type AetherFluxRibbonPoint=Readonly<AetherParticleVector&{
  section:number;width:number;opacity:number;
}>;
type Mutable<T>={-readonly [K in keyof T]:T[K]};
const fit=(v:number|undefined,fallback:number,min:number,max:number)=>
  v!==undefined&&Number.isFinite(v)?Math.min(max,Math.max(min,v)):fallback;
const valid=(p:AetherParticleVector)=>
  Number.isFinite(p.x)&&Number.isFinite(p.y)&&Number.isFinite(p.z)&&Math.max(Math.abs(p.x),Math.abs(p.y),Math.abs(p.z))<100_000;
const LIMIT=24;
const STRIDE=5;

/**
 * Fixed-capacity age-stamped path; retain distance across input frames so
 * refresh rate and sampled micro-motions do not decide vertex spacing.
 */
export function createAetherFluxRibbonPath(options:AetherFluxRibbonOptions={}){
  const reduced=options.reducedMotion===true;
  const capacity=Math.floor(fit(options.maxSamples,72,8,reduced?28:144));
  const duration=fit(options.duration,.38,.04,4)*(reduced?.64:1);
  const minDistance=fit(options.minDistance,.083,.012,10)*(reduced?1.45:1);
  const maxSegment=fit(options.maxSegment,Math.max(.35,minDistance),minDistance,40);
  const width=fit(options.width,.17,.008,8)*(reduced?.72:1);
  const data=new Float64Array(capacity*STRIDE);
  let length=0,head=0,track=1,now=0;
  let hasInput=false,carry=0,lastX=0,lastY=0,lastZ=0,lastAt=0;
  const view:Mutable<AetherFluxRibbonPoint>={x:0,y:0,z:0,section:0,width:0,opacity:0};
  const index=(i:number)=>((head+i)%capacity)*STRIDE;
  function trim(){
    while(length&&now-data[index(0)+3]!>=duration){
      head=(head+1)%capacity;length--;
    }
    if(!length){hasInput=false;carry=0;}
  }
  function push(x:number,y:number,z:number,stamp:number){
    if(length===capacity){head=(head+1)%capacity;length--;}
    const i=index(length++);
    data[i]=x;data[i+1]=y;data[i+2]=z;data[i+3]=stamp;data[i+4]=track;
  }
  function breakTrail(){track++;hasInput=false;carry=0;}
  function sample(point:AetherParticleVector){
    if(!valid(point))return false;
    const {x,y,z}=point;
    const deltaX=x-lastX,deltaY=y-lastY,deltaZ=z-lastZ;
    const distance=Math.hypot(deltaX,deltaY,deltaZ);
    if(!hasInput||distance>maxSegment||distance+carry>=minDistance*(LIMIT+1)){
      if(hasInput)breakTrail();
      push(x,y,z,now);
      hasInput=true;lastX=x;lastY=y;lastZ=z;lastAt=now;
      return true;
    }
    if(distance<1e-10)return false;
    let offset=minDistance-carry,inserted=0;
    while(offset<=distance+1e-9&&inserted<LIMIT){
      const f=Math.min(1,offset/distance);
      push(lastX+deltaX*f,lastY+deltaY*f,lastZ+deltaZ*f,lastAt+(now-lastAt)*f);
      offset+=minDistance;inserted++;
    }
    carry=Math.max(0,Math.min(minDistance-1e-9,distance-offset+minDistance));
    lastX=x;lastY=y;lastZ=z;lastAt=now;
    return inserted>0;
  }
  return {
    capacity,get count(){return length;},sample,breakTrail,
    advance(dtSeconds:number){
      if(!Number.isFinite(dtSeconds)||dtSeconds<=0)return;
      now+=Math.min(.1,dtSeconds);trim();
    },
    clear(){head=0;length=0;now=0;lastAt=0;breakTrail();},
    /** view is shared between calls; consume synchronously and do not retain. */
    visit(fn:(point:AetherFluxRibbonPoint)=>void){
      for(let n=0;n<length;n++){
        const i=index(n);
        const t=Math.max(0,Math.min(1,(now-data[i+3]!)/duration)), tail=1-t;
        view.x=data[i]!;view.y=data[i+1]!;view.z=data[i+2]!;view.section=data[i+4]!;
        view.width=width*(.12+.88*tail)**.8;
        view.opacity=tail*tail*(reduced?.46:1);
        fn(view);
      }
    },
  };
}
