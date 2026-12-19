import {describe,expect,it} from 'vitest';
import {type ScraplineBlueprint,type ScraplinePart} from '../../src/features/activities/scraplineAssembly';
import {turnScraplineRotation} from '../../src/features/activities/scraplineOrientation';
import {createScraplineSimulation,damageScraplinePart,repairScraplineSimulation,scraplineDriveStats,stepScraplineSimulation} from '../../src/features/activities/scraplineSimulation';

const part=(kind:ScraplinePart['kind'],x=0,y=0,z=0,rotation=0)=>({kind,x,y,z,rotation,paint:0});
const rig:ScraplineBlueprint=[
  part('core'),part('battery',0,1),part('wing',-1),part('wing',1),part('thruster',0,0,-1),
];
const spawn=(build:ScraplineBlueprint=rig)=>createScraplineSimulation(build,{arenaHalfExtent:120});
const cruise={throttle:1,steer:0};
const idle={throttle:0,steer:0};

describe('Scrapline airframe simulation',()=>{
  it('produces no lift at rest and takes off by building forward airspeed',()=>{
    const sim=spawn();
    stepScraplineSimulation(sim,idle,90);
    expect(scraplineDriveStats(sim).altitude).toBe(0);
    stepScraplineSimulation(sim,cruise,140);
    const flight=scraplineDriveStats(sim);
    expect(flight.airborne).toBe(true);
    expect(flight.altitude).toBeGreaterThan(.45);
    expect(sim.body.z).toBeGreaterThan(7);
  });
  it('redirects acceleration when the same thruster faces sideways or upwards',()=>{
    const side=spawn(rig.map(p=>p.kind==='thruster'?{...p,rotation:turnScraplineRotation(0,'y')}:p));
    const up=spawn(rig.map(p=>p.kind==='thruster'?{...p,rotation:turnScraplineRotation(0,'x',-1)}:p));
    stepScraplineSimulation(side,cruise,60);stepScraplineSimulation(up,cruise,40);
    expect(side.body.x).toBeGreaterThan(2);expect(Math.abs(side.body.z)).toBeLessThan(.5);
    expect(scraplineDriveStats(side).altitude).toBeCloseTo(0,1);
    expect(scraplineDriveStats(up).altitude).toBeGreaterThan(.5);
  });
  it('banks toward the surviving aerofoil and removes lift when both are gone',()=>{
    const intact=spawn(),damaged=spawn();
    for(const sim of [intact,damaged])stepScraplineSimulation(sim,cruise,110);
    damageScraplinePart(damaged,{x:-1,y:0,z:0},100);
    for(const sim of [intact,damaged])stepScraplineSimulation(sim,cruise,35);
    expect(Math.abs(damaged.body.roll)).toBeGreaterThan(Math.abs(intact.body.roll)+.15);
    expect(damaged.body.y).toBeLessThan(intact.body.y);
    damageScraplinePart(damaged,{x:1,y:0,z:0},100);
    stepScraplineSimulation(damaged,cruise,150);
    expect(scraplineDriveStats(damaged).altitude).toBe(0);
    expect(damaged.original).toEqual(intact.original);
    repairScraplineSimulation(damaged);
    expect(damaged.blueprint).toEqual(intact.blueprint);
    expect(scraplineDriveStats(damaged).wings).toBe(2);
  });
  it('applies the weight tradeoff and keeps sideways aerofoils from providing ordinary forward lift',()=>{
    const heavy=spawn([...rig,part('armor',0,-1),part('armor',0,-2),part('armor',0,-3)]);
    const side=spawn(rig.map(p=>p.kind==='wing'?{...p,rotation:turnScraplineRotation(0,'z')}:p));
    const intact=spawn();
    for(const sim of [heavy,side,intact])stepScraplineSimulation(sim,cruise,95);
    expect(scraplineDriveStats(side).altitude).toBe(0);
    expect(scraplineDriveStats(heavy).altitude).toBeLessThan(scraplineDriveStats(intact).altitude);
  });
});
