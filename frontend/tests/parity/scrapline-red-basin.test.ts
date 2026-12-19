import {describe,expect,it} from 'vitest';
import {sampleScraplineRedBasin,scraplineRedBasinBypassBlend} from '../../src/features/activities/scraplineRedBasin';
import {createScraplineSimulation,stepScraplineSimulation} from '../../src/features/activities/scraplineSimulation';
import {createScraplineLocalMatch} from '../../src/features/activities/scraplineLocalMatch';
import {SCRAPLINE_TRAINING_BOT} from '../../src/features/activities/scraplineLocalMatch';

describe('Scrapline Red Basin',()=>{
  it('keeps spawn and the wide center lane flush while side dunes change elevation',()=>{
    for(const z of [-18,-8,0,8,18]){
      expect(sampleScraplineRedBasin(0,z)).toBe(0);
      expect(sampleScraplineRedBasin(3.2,z)).toBe(0);
      expect(sampleScraplineRedBasin(15,z)).toBeGreaterThan(0);
    }
    const match=createScraplineLocalMatch(SCRAPLINE_TRAINING_BOT);
    expect(match.player.options.groundHeight).toBe(sampleScraplineRedBasin);
    expect(match.bot.options.groundHeight).toBe(sampleScraplineRedBasin);
  });
  it('keeps both marked bypasses drivable and rejoins the flat approaches',()=>{
    for(const side of [-1,1]){
      expect(scraplineRedBasinBypassBlend(side*11.3,0)).toBe(1);
      expect(scraplineRedBasinBypassBlend(side*4.9,13)).toBeGreaterThan(.8);
      expect(scraplineRedBasinBypassBlend(0,0)).toBe(0);
      expect(scraplineRedBasinBypassBlend(side*11.3,18)).toBe(0);
      for(let z=-12;z<=12;z+=.25){
        let strongest=0;
        for(let x=4.5;x<=12;x+=.25){
          const xx=x*side,h=sampleScraplineRedBasin(xx,z);
          strongest=Math.max(strongest,scraplineRedBasinBypassBlend(xx,z));
          if(scraplineRedBasinBypassBlend(xx,z)>.85){
            expect(Math.abs(sampleScraplineRedBasin(xx,z+.25)-h)).toBeLessThan(.11);
            expect(Math.abs(sampleScraplineRedBasin(xx+.25,z)-h)).toBeLessThan(.11);
          }
        }
        expect(strongest).toBeGreaterThan(.85);
      }
    }
  });
  it('drives an assembled wheeled bot along both raised routes',()=>{
    for(const side of [-1,1]){
      const spawn={x:side*11.3,z:-1.6};
      const vehicle=createScraplineSimulation(SCRAPLINE_TRAINING_BOT,{
        spawn,arenaHalfExtent:18,groundHeight:sampleScraplineRedBasin,
      });
      const initialY=vehicle.body.y;
      for(let i=0;i<120;i++)stepScraplineSimulation(vehicle,{throttle:.65,steer:0});
      expect(vehicle.body.z).toBeGreaterThan(spawn.z+1);
      expect(Math.abs(vehicle.body.x-spawn.x)).toBeLessThan(.35);
      expect(Math.abs(vehicle.body.y-initialY)).toBeLessThan(.2);
    }
  });
  it('uses a continuous low profile with no large jumps at the ground seams',()=>{
    for(let x=-18;x<=18;x+=.5)for(let z=-18;z<=18;z+=.5){
      const h=sampleScraplineRedBasin(x,z),next=sampleScraplineRedBasin(x+.5,z);
      expect(h).toBeLessThan(2); expect(Math.abs(next-h)).toBeLessThan(.5);
    }
  });
});
