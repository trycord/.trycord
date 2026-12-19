import {expect,it} from 'vitest';
import {inspectScraplineBlueprint,parseScraplineBlueprint,serializeScraplineBlueprint,type ScraplinePart} from '../../src/features/activities/scraplineAssembly';
import {
  createScraplineLocalMatch, scraplineMatchPartPosition, stepScraplineLocalMatch, SCRAPLINE_PULSE_COOLDOWN_TICKS,
} from '../../src/features/activities/scraplineLocalMatch';
import {damageScraplinePart,scraplineDriveStats} from '../../src/features/activities/scraplineSimulation';

const part=(kind:ScraplinePart['kind'],x=0,y=0,z=0):ScraplinePart=>({kind,x,y,z,rotation:0,paint:0});
const blueprint=[part('core'),part('wheel',-1),part('wheel',1),part('battery',0,0,-1),part('pulse',0,1)];
const idle={throttle:0,steer:0};
const pulse={...idle,pulse:true};

it('starts opposed, runs from a reproducible state, and steps the actual moving bot',()=>{
  const a=createScraplineLocalMatch(blueprint),b=createScraplineLocalMatch([...blueprint].reverse());
  expect(a.durationTicks).toBe(45*60);
  expect(a.player.body.z).toBe(-8);expect(a.bot.body.z).toBe(8);
  expect(a.player.body.yaw).toBe(0);
  expect(a.bot.body.yaw).toBeCloseTo(Math.PI);
  const control={throttle:.67,steer:.25};
  stepScraplineLocalMatch(a,control,300);
  for(let i=0;i<30;i++)stepScraplineLocalMatch(b,control,10);
  expect(a.player.body).toEqual(b.player.body);
  expect(a.bot.body).toEqual(b.bot.body);
  expect(a.pulses).toEqual(b.pulses);
  expect(a.bot.body.z).toBeLessThan(8);
  expect(a.remainingTicks).toBe(a.durationTicks-300);
});

it('charges first, then advances the visual projectile without an instantaneous hit',()=>{
  const match=createScraplineLocalMatch(blueprint);
  match.player.body.z=2;
  stepScraplineLocalMatch(match,pulse,1);
  const started=match.shots.player!;
  expect(started.launchedAt).toBeNull();
  expect(match.pulses.player).toBeUndefined();
  stepScraplineLocalMatch(match,idle,9);
  expect(started.launchedAt).toBe(10);
  expect(started.position.z).toBeGreaterThan(started.from.z);
  expect(match.bot.health).toEqual({});
  stepScraplineLocalMatch(match,idle,26);
  expect(match.pulses.player).toMatchObject({kind:'tag',target:'armor'});
});

it('rate limits held fire, and never hits a target outside the swept range or behind the craft',()=>{
  const match=createScraplineLocalMatch(blueprint);
  stepScraplineLocalMatch(match,pulse,50);
  expect(match.pulses.player).toMatchObject({kind:'miss'});
  expect(match.playerReadyTick).toBe(1+SCRAPLINE_PULSE_COOLDOWN_TICKS);
  expect(match.shots.player).toBeUndefined();
  match.player.body.yaw=Math.PI;
  stepScraplineLocalMatch(match,pulse,50);
  expect(match.pulses.player?.kind).toBe('miss');
  expect(match.pulses.player?.tick).toBeGreaterThan(55);
  expect(match.bot.blueprint).toEqual(match.bot.original);
  expect(match.playerScore).toBe(0);
});

it('selects the front attached plate on arrival and exposes the next connected cell',()=>{
  const match=createScraplineLocalMatch(blueprint);
  match.player.body.z=2;
  stepScraplineLocalMatch(match,pulse,40);
  expect(match.pulses.player?.target).toBe('armor');
  expect(match.pulses.player?.kind).toBe('tag');
  stepScraplineLocalMatch(match,pulse,SCRAPLINE_PULSE_COOLDOWN_TICKS);
  expect(match.pulses.player?.kind).toBe('break');
  expect(match.playerScore).toBe(1);
  expect(match.bot.blueprint.some(p=>p.kind==='armor')).toBe(false);
  stepScraplineLocalMatch(match,pulse,SCRAPLINE_PULSE_COOLDOWN_TICKS);
  expect(match.pulses.player?.target).toBe('beam');
  expect(match.playerScore).toBe(2);
});

it('does not damage a component which moves away after launch',()=>{
  const match=createScraplineLocalMatch(blueprint);
  match.player.body.z=2;
  stepScraplineLocalMatch(match,pulse,11);
  expect(match.shots.player?.launchedAt).toBe(10);
  match.bot.body.x=4;
  stepScraplineLocalMatch(match,idle,35);
  expect(match.pulses.player?.kind).toBe('miss');
  expect(match.bot.health).toEqual({});
});

it('breaks a targeted drive module and never mutates the original workshop build',()=>{
  const draft=blueprint.map(p=>Object.freeze({...p}));Object.freeze(draft);
  const match=createScraplineLocalMatch(draft);
  const wheel=match.bot.blueprint.find(p=>p.kind==='wheel'&&p.x===-1)!;
  const cell=scraplineMatchPartPosition(match.bot,wheel);
  match.player.body.x=cell.x;match.player.body.z=cell.z-3.5;
  stepScraplineLocalMatch(match,pulse,33);
  expect(match.pulses.player).toMatchObject({kind:'break',target:'wheel'});
  expect(scraplineDriveStats(match.bot).driveWheels).toBe(1);
  expect(match.bot.original.filter(p=>p.kind==='wheel')).toHaveLength(2);
  expect(draft).toEqual(blueprint);
  expect(match.player.original).toEqual(createScraplineLocalMatch(draft).player.original);
});

it('lets the bot disable the core without player input, freezes results, and leaves no state in a rematch',()=>{
  const match=createScraplineLocalMatch(blueprint);
  for(let i=0;i<4;i++)stepScraplineLocalMatch(match,idle,600);
  expect(match.outcome).toBe('bot');
  expect(match.player.coreDestroyed).toBe(true);
  expect(match.pulses.bot?.kind).toBe('core');
  const settled=match.tick,score=match.botScore;
  stepScraplineLocalMatch(match,pulse,600);
  expect(match.tick).toBe(settled);
  expect(match.botScore).toBe(score);
  expect(blueprint).toHaveLength(5);
  const rematch=createScraplineLocalMatch(blueprint);
  expect(rematch.tick).toBe(0);
  expect(rematch.player.blueprint).toEqual(match.player.original);
  expect(rematch.botScore).toBe(0);
});

it('uses the 30–60 second timer and resolves tied scores into a draw',()=>{
  const match=createScraplineLocalMatch(blueprint,{durationSeconds:3});
  expect(match.durationTicks).toBe(30*60);
  // Start one tick from expiry: positions remain out of range and tied.
  match.tick=match.durationTicks-1;
  stepScraplineLocalMatch(match,idle);
  expect(match.remainingTicks).toBe(0);expect(match.outcome).toBe('draw');
  expect(createScraplineLocalMatch(blueprint,{durationSeconds:200}).durationTicks).toBe(60*60);
});

it('deploys an authored power-ready pulse design without altering its saved grid',()=>{
  const legacy=blueprint.filter(cell=>cell.kind!=='pulse');
  expect(inspectScraplineBlueprint(legacy)).toMatchObject({ready:true,combatReady:false});
  expect(inspectScraplineBlueprint(blueprint)).toMatchObject({ready:true,combatReady:true,pulses:1});
  expect(parseScraplineBlueprint(serializeScraplineBlueprint(blueprint))).toContainEqual(part('pulse',0,1));
  const unarmed=createScraplineLocalMatch(legacy);
  stepScraplineLocalMatch(unarmed,pulse,12);
  expect(unarmed.shots.player).toBeUndefined();
  expect(unarmed.playerReadyTick).toBe(0);
});

it('cancels a charging shot when the mounted repeater breaks and cannot charge a new shot',()=>{
  const match=createScraplineLocalMatch(blueprint);
  stepScraplineLocalMatch(match,pulse,1);
  const queued=match.shots.player!;
  expect(queued.mountCell).toEqual(part('pulse',0,1));
  damageScraplinePart(match.player,queued.mountCell,1000);
  stepScraplineLocalMatch(match,pulse,100);
  expect(match.shots.player).toBeUndefined();
  expect(match.pulses.player).toBeUndefined();
  expect(match.player.original).toContainEqual(part('pulse',0,1));
});

it('uses the direction of the placed part instead of the core heading',()=>{
  const match=createScraplineLocalMatch(blueprint.map(p=>p.kind==='pulse'?{...p,rotation:1}:p));
  stepScraplineLocalMatch(match,pulse,11);
  expect(match.shots.player?.direction.x).toBeCloseTo(1);
  expect(match.shots.player?.direction.z).toBeCloseTo(0);
});
