import {describe,expect,it} from 'vitest';
import type {AetherParticleBurst} from '../../src/features/activities/clientParticleCore';
import type {ScraplineLocalPulse,ScraplineProjectile} from '../../src/features/activities/scraplineLocalMatch';
import {createScraplinePulseParticles,SCRAPLINE_PULSE_COLORS} from '../../src/features/activities/scraplinePulseParticles';
import {SCRAPLINE_CELL_METRES} from '../../src/features/activities/scraplineSimulation';

const origin={x:0,y:.65,z:0};
const forward={x:0,y:0,z:1};
const projectile=(travel=0,launchedAt:number|null=10):ScraplineProjectile=>({
  source:'player',readyAt:10,launchedAt,travel,from:origin,position:{...origin,z:travel},direction:forward,mountCell:{kind:'pulse',x:0,y:1,z:0,rotation:0,paint:0},
});
const impact=(kind:ScraplineLocalPulse['kind'],tick=16):ScraplineLocalPulse=>({
  source:'player',tick,from:origin,to:{...origin,z:1.3},kind,
});

describe('Scrapline particle event projection',()=>{
  it('only emits a muzzle burst on launch and deposits at most five trail samples once per observed tick',()=>{
    const sync=createScraplinePulseParticles(),events:AetherParticleBurst[]=[];
    const emit=(spec:AetherParticleBurst)=>events.push(spec);
    sync({side:'player',tick:5,shot:projectile(0,null)},emit);
    expect(events).toHaveLength(0);
    sync({side:'player',tick:10,shot:projectile(.25)},emit);
    expect(events.map(e=>e.kind)).toEqual(['glow','spark','trail','trail']);
    expect(events[0]?.origin).toEqual({x:0,y:1,z:0});
    events.length=0;
    sync({side:'player',tick:10,shot:projectile(.25)},emit);
    expect(events).toHaveLength(0);
    sync({side:'player',tick:19,shot:projectile(6)},emit);
    expect(events).toHaveLength(5);
    expect(events[0]?.origin.z).toBeGreaterThan(6/SCRAPLINE_CELL_METRES-1.45);
    expect(events[4]?.origin.z).toBeCloseTo(6/SCRAPLINE_CELL_METRES);
  });

  it('does not spawn false impacts; contact and armor failure have distinct, single effects',()=>{
    const sync=createScraplinePulseParticles(),events:AetherParticleBurst[]=[];
    const emit=(spec:AetherParticleBurst)=>events.push(spec);
    sync({side:'player',tick:16,impact:impact('miss')},emit);
    expect(events).toHaveLength(0);
    sync({side:'player',tick:20,impact:impact('tag',20)},emit);
    expect(events.map(e=>e.kind)).toEqual(['glow','glow','spark','spark']);
    events.length=0;
    const broken=impact('break',26);
    sync({side:'bot',tick:26,impact:{...broken,source:'bot'}},emit);
    expect(events.map(e=>e.kind)).toEqual(['glow','glow','spark','spark','spark','smoke']);
    expect(events[0]).toMatchObject({color:SCRAPLINE_PULSE_COLORS.bot,origin:{x:0,y:1,z:2}});
    events.length=0;
    sync({side:'bot',tick:28,impact:{...broken,source:'bot'}},emit);
    sync({side:'player',tick:60,impact:impact('break',43)},emit);
    expect(events).toHaveLength(0);
  });
  it('scales only confirmed component outcomes and keeps each burst bounded',()=>{
    const sync=createScraplinePulseParticles();
    const counts:number[]=[];
    for(const [i,result] of (['miss','tag','break','core'] as const).entries()){
      const sample:AetherParticleBurst[]=[];
      const tick=100+i;
      sync({side:'player',tick,impact:impact(result,tick)},spec=>sample.push(spec));
      counts.push(sample.reduce((sum,e)=>sum+(e.count??0),0));
      expect(sample.filter(e=>e.kind==='smoke')).toHaveLength(result==='break'||result==='core'?1:0);
      if(result!=='miss'){
        expect(sample[0]?.size).toBeGreaterThan(sample[1]?.size??0);
        expect(sample[1]?.lifetime).toBeLessThan(sample[0]?.lifetime??0);
      }
    }
    expect(counts[0]).toBe(0);
    expect(counts[1]).toBeLessThan(counts[2]!);
    expect(counts[2]).toBeLessThan(counts[3]!);
    expect(counts[3]).toBeLessThan(48);
  });

});
