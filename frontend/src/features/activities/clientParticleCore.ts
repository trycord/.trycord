/** Cosmetic CPU emitter. Fixed storage, seeds are for reproducible effects, never gameplay. */
export type AetherParticleKind='spark'|'glow'|'smoke'|'trail';
export type AetherParticleProfile='low'|'medium'|'high'|'ultra';
export type AetherParticleVector=Readonly<{x:number;y:number;z:number}>;
export type AetherParticleBurst=Readonly<{
  kind:AetherParticleKind;origin:AetherParticleVector;direction?:AetherParticleVector;
  color?:number;count?:number;speed?:number;spread?:number;lifetime?:number;size?:number;seed?:number;
}>;
export type AetherParticleOptions=Readonly<{profile?:AetherParticleProfile;reducedMotion?:boolean}>;
export type AetherParticle=Readonly<{
  kind:AetherParticleKind;x:number;y:number;z:number;vx:number;vy:number;vz:number;
  color:number;alpha:number;size:number;phase:number;
}>;
const profiles={
  low:{capacity:96,burst:14,density:.48,smoke:.36},
  medium:{capacity:256,burst:28,density:.75,smoke:.70},
  high:{capacity:560,burst:56,density:1,smoke:1},
  ultra:{capacity:960,burst:80,density:1.28,smoke:1.2},
} as const;
const types=['spark','glow','smoke','trail'] as const;
const defaults={
  spark:{count:11,speed:5.8,spread:1.2,lifetime:.32,size:.09},
  glow:{count:1,speed:0,spread:0,lifetime:.24,size:.95},
  smoke:{count:5,speed:.6,spread:1,lifetime:.72,size:.26},
  trail:{count:1,speed:0,spread:0,lifetime:.23,size:.14},
} as const;
type Mutable<T>={-readonly [K in keyof T]:T[K]};
const fit=(v:number|undefined,fallback:number,min:number,max:number)=>
  v!==undefined&&Number.isFinite(v)?Math.min(max,Math.max(min,v)):fallback;
const valid=(p:AetherParticleVector)=>[p.x,p.y,p.z].every(n=>Number.isFinite(n)&&Math.abs(n)<100_000);
const clamp=(v:number)=>Math.max(0,Math.min(1,v));
const WORDS=13;
const X=0,Y=1,Z=2,VX=3,VY=4,VZ=5,LIFE=6,AGE=7,SIZE=8,COLOR=9,KIND=10,PHASE=11,GAIN=12;

export function createAetherParticlePool({profile='high',reducedMotion=false}:AetherParticleOptions={}){
  const rules=profiles[profile]??profiles.high;
  const capacity=reducedMotion?Math.min(rules.capacity,72):rules.capacity;
  const slots=new Float64Array(capacity*WORDS);
  let live=0,sequence=0;
  let randomState=0;
  const random=()=>{
    randomState^=randomState<<13;randomState^=randomState>>>17;randomState^=randomState<<5;
    return (randomState>>>0)/4294967296;
  };
  const sample:Mutable<AetherParticle>={kind:'glow',x:0,y:0,z:0,vx:0,vy:0,vz:0,color:0,alpha:0,size:0,phase:0};
  function burst(request:AetherParticleBurst){
    const rule=defaults[request.kind];
    if(!rule||!valid(request.origin))return 0;
    const i=types.indexOf(request.kind);
    const count=Math.floor(fit(request.count,rule.count,0,96));
    if(count===0||live===capacity||(reducedMotion&&request.kind==='smoke'))return 0;
    const density=rules.density*(request.kind==='smoke'?rules.smoke:1)*(reducedMotion?.22:1);
    const limit=reducedMotion?Math.min(4,rules.burst):rules.burst;
    const actual=Math.min(limit,capacity-live,Math.max(1,Math.round(count*density)));
    const speed=fit(request.speed,rule.speed,0,45)*(reducedMotion?.55:1);
    const spread=fit(request.spread,rule.spread,0,Math.PI);
    const lifetime=fit(request.lifetime,rule.lifetime,.025,4)*(reducedMotion?.7:1);
    const size=fit(request.size,rule.size,.006,8)*(reducedMotion?.74:1);
    const color=Math.floor(fit(request.color,0xffffff,0,0xffffff));
    randomState=((request.seed??++sequence)|0)||0x6938291;
    const d=request.direction;
    const length=d&&valid(d)?Math.hypot(d.x,d.y,d.z):0;
    const direction=length>.00001&&d;
    const dx=direction?direction.x/length:0,dy=direction?direction.y/length:1,dz=direction?direction.z/length:0;
    // Basis around the input direction. Undirected bursts sample a full sphere.
    const hx=Math.abs(dy)<.92?0:1,hy=1-hx;
    const bx=hy*dz,by=-hx*dz,bz=hx*dy-hy*dx;
    const bl=Math.hypot(bx,by,bz)||1;
    const ux=bx/bl,uy=by/bl,uz=bz/bl;
    const wx=dy*uz-dz*uy,wy=dz*ux-dx*uz,wz=dx*uy-dy*ux;
    const c=direction?Math.cos(spread):-1;
    for(let n=0;n<actual;n++){
      const offset=live++*WORDS;
      const a=random()*Math.PI*2;
      const z=c+(1-c)*random(),r=Math.sqrt(Math.max(0,1-z*z));
      const b=Math.cos(a)*r,e=Math.sin(a)*r;
      const s=speed*(count===1?1:.5+.75*random());
      slots[offset+X]=request.origin.x;slots[offset+Y]=request.origin.y;slots[offset+Z]=request.origin.z;
      slots[offset+VX]=(z*dx+b*ux+e*wx)*s;
      slots[offset+VY]=(z*dy+b*uy+e*wy)*s;
      slots[offset+VZ]=(z*dz+b*uz+e*wz)*s;
      slots[offset+KIND]=i;slots[offset+COLOR]=color;
      slots[offset+LIFE]=lifetime*(count===1?1:.72+.62*random());slots[offset+AGE]=0;
      slots[offset+SIZE]=size*(count===1?1:.64+.62*random());
      slots[offset+PHASE]=random();
      slots[offset+GAIN]=reducedMotion?.58:.74+.26*random();
    }
    return actual;
  }
  function advance(dt:number){
    if(!Number.isFinite(dt)||dt<=0||live===0)return;
    const elapsed=Math.min(dt,.1);
    for(let i=0;i<live;){
      const offset=i*WORDS;
      const age=slots[offset+AGE]!+elapsed;
      if(age>=slots[offset+LIFE]!){
        live--;
        if(i!==live)slots.copyWithin(offset,live*WORDS,(live+1)*WORDS);
        continue;
      }
      const kind=slots[offset+KIND]!;
      slots[offset+AGE]=age;
      const drag=Math.exp(-elapsed*(kind===0?2.45:kind===2?1.12:2.1));
      const lift=(kind===0?-3.8:kind===2?.86:0)*elapsed;
      const vx=slots[offset+VX]!*drag,vy=slots[offset+VY]!*drag+lift,vz=slots[offset+VZ]!*drag;
      slots[offset+VX]=vx;slots[offset+VY]=vy;slots[offset+VZ]=vz;
      slots[offset+X]=slots[offset+X]!+vx*elapsed;
      slots[offset+Y]=slots[offset+Y]!+vy*elapsed;
      slots[offset+Z]=slots[offset+Z]!+vz*elapsed;
      i++;
    }
  }
  return {
    capacity,get count(){return live;},burst,advance,clear(){live=0;},
    /** The view is shared between calls. Do not retain it outside the visitor. */
    visit(fn:(view:AetherParticle)=>void){
      for(let i=0;i<live;i++){
        const o=i*WORDS;
        const t=clamp(slots[o+AGE]!/slots[o+LIFE]!);
        sample.kind=types[slots[o+KIND]!]!;
        sample.x=slots[o+X]!;sample.y=slots[o+Y]!;sample.z=slots[o+Z]!;
        sample.vx=slots[o+VX]!;sample.vy=slots[o+VY]!;sample.vz=slots[o+VZ]!;
        sample.color=slots[o+COLOR]!;sample.phase=slots[o+PHASE]!;
        const factor=sample.kind==='smoke'?clamp(.17+3.1*t)*(1-t)**1.4:(1-t)**(sample.kind==='glow'?2.4:1.4);
        const shape=sample.kind==='smoke'?1.0+1.9*t:sample.kind==='glow'?.82+1.25*t:1-.49*t;
        sample.alpha=factor*slots[o+GAIN]!;
        sample.size=slots[o+SIZE]!*shape;
        fn(sample);
      }
    },
  };
}
