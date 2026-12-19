import type { AetherParticleBurst } from './clientParticleCore';
import type { ScraplineLocalPulse, ScraplineLocalSide, ScraplineProjectile } from './scraplineLocalMatch';
import { SCRAPLINE_CELL_METRES } from './scraplineSimulation';

export const SCRAPLINE_PULSE_COLORS={player:0x50e5ff,bot:0xff557b} as const;
const CONTACT_HOT=0xeaffff;
/** Relative composition, not damage. The existing actual impact result picks a preset. */
export const SCRAPLINE_PULSE_IMPACT_STYLE={
  tag:{ticks:7,radial:.39,radius:.52,sparks:6,fringe:3,chips:0,smoke:0},
  break:{ticks:11,radial:.52,radius:.79,sparks:11,fringe:6,chips:6,smoke:4},
  core:{ticks:14,radial:.68,radius:1.04,sparks:16,fringe:8,chips:10,smoke:7},
} as const;
const CELL=SCRAPLINE_CELL_METRES;
type Cursor={
  shot:number;
  impact:number;
  trailTick:number;
  tail?:AetherParticleBurst['origin'];
};
type Emit=(spec:AetherParticleBurst)=>unknown;
type Sample=Readonly<{
  side:ScraplineLocalSide; tick:number;
  shot?:ScraplineProjectile;
  impact?:ScraplineLocalPulse;
}>;

function world(point:{x:number;y:number;z:number}):AetherParticleBurst['origin'] {
  return {x:point.x/CELL,y:point.y/CELL,z:point.z/CELL};
}

/** Cosmetic projection from the existing fixed-step combat snapshots. No inputs or state changes. */
export function createScraplinePulseParticles() {
  const init=():Cursor=>({shot:-1,impact:-1,trailTick:-1});
  const cursors={player:init(),bot:init()};
  return ({side,tick,shot,impact}:Sample,emit:Emit)=>{
    const state=cursors[side],color=SCRAPLINE_PULSE_COLORS[side];
    const hit=impact?.kind;
    if(impact&&impact.tick>state.impact){
      state.impact=impact.tick;
      // Do not replay an old scene on late mount or after tab suspension.
      if(hit&&hit!=='miss'&&tick-impact.tick<=8){
        const origin=world(impact.to),style=SCRAPLINE_PULSE_IMPACT_STYLE[hit];
        const seed=impact.tick*19+(side==='bot'?7:0);
        const recoil={x:impact.from.x-impact.to.x,y:.75,z:impact.from.z-impact.to.z};
        emit({kind:'glow',origin,color,count:1,size:style.radial,lifetime:.16,seed});
        emit({kind:'glow',origin,color:CONTACT_HOT,count:1,size:style.radial*.44,lifetime:.095,seed:seed+1});
        emit({kind:'spark',origin,direction:recoil,color:CONTACT_HOT,count:style.sparks,speed:5.7,spread:.96,lifetime:.25,size:.047,seed:seed+2});
        emit({kind:'spark',origin,direction:{x:0,y:1,z:0},color,count:style.fringe,speed:3.3,spread:1.7,lifetime:.34,size:.069,seed:seed+3});
        if(style.chips)emit({kind:'spark',origin,direction:{x:0,y:1,z:0},color:0xffaa57,count:style.chips,speed:2.7,spread:1.1,lifetime:.41,size:.063,seed:seed+4});
        if(style.smoke)emit({kind:'smoke',origin,direction:{x:0,y:1,z:0},color:0x697f8a,count:style.smoke,speed:1.05,spread:1.2,lifetime:.67,size:.17,seed:seed+5});
      }
    }
    const launch=shot?.launchedAt;
    if(!shot||launch==null){state.tail=undefined;return;}
    const current=world(shot.position);
    if(launch!==state.shot){
      state.shot=launch;state.tail=world(shot.from);state.trailTick=launch-1;
      if(tick-launch<=6){
        const origin=world(shot.from),seed=launch*37+(side==='bot'?1:0);
        emit({kind:'glow',origin,color,count:1,size:.31,lifetime:.15,seed});
        emit({kind:'spark',origin,direction:shot.direction,color,count:5,speed:2.35,spread:.47,size:.038,lifetime:.15,seed:seed+1});
      }
    }
    if(tick<=state.trailTick)return;
    const tail=state.tail??current,dx=current.x-tail.x,dy=current.y-tail.y,dz=current.z-tail.z;
    // Fill the newest segment at low FPS but never draw a screen-long streak
    // when the tab resumes. A repeated display sample of a sim tick emits zero.
    const distance=Math.hypot(dx,dy,dz),steps=Math.min(5,Math.ceil(distance/.37));
    const visibleSpan=Math.min(1,1.45/Math.max(.001,distance));
    for(let i=1;i<=steps;i++){
      const n=1-visibleSpan*(1-i/steps);
      emit({kind:'trail',origin:{x:tail.x+dx*n,y:tail.y+dy*n,z:tail.z+dz*n},direction:shot.direction,
        color,count:1,speed:0,spread:0,lifetime:.105,size:.077,seed:tick*13+i});
    }
    state.trailTick=tick;state.tail=current;
  };
}
