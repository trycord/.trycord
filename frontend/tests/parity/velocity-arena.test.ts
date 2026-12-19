import {expect,it} from 'vitest';
import {arenaHandling,newArena,stepArena} from '../../src/features/activities/velocityArena';
import {editBuild,newBuild,type Build} from '../../src/features/activities/velocityModular';

const fit=(grid:Build,index:number,kind:'wheel'|'hover'|'cell')=>editBuild(grid,index,kind)!;
const rolling=()=>fit(fit(newBuild(),23,'wheel'),25,'wheel');
const floating=()=>fit(fit(fit(newBuild(),23,'hover'),25,'hover'),17,'cell');
const idle={throttle:0,turn:0,pulse:false};
it('lets the mounted practice action break a bot module; cover blocks both hit and drawn pulse',()=>{
  let arena=newArena(rolling());
  arena=stepArena(arena,{...idle,pulse:true},.02);
  expect(arena.bot.grid.filter(k=>k==='wheel')).toHaveLength(1);
  expect(arena.pulses.some(p=>p.team==='player'&&p.hit)).toBe(true);
  let behind=newArena(rolling());
  behind={...behind,player:{...behind.player,body:{...behind.player.body,x:230,y:110}},
    bot:{...behind.bot,body:{...behind.bot.body,x:410,y:110}}};
  behind=stepArena(behind,{...idle,pulse:true},.02);
  expect(behind.bot.grid.filter(k=>k==='wheel')).toHaveLength(2);
  expect(behind.pulses[0]?.to.x).toBeCloseTo(270);
});
it.each([['wheel',rolling],['hover',floating]] as const)('bot breaks a %s, visibly reducing actual acceleration without editing the blueprint',(kind,blueprint)=>{
  const design=blueprint(),original=arenaHandling(design);
  let state=newArena(design);
  for(let i=0;i<83;i++)state=stepArena(state,idle,.02);
  expect(state.lastLost).toBe(kind);
  expect(design.filter(k=>k===kind)).toHaveLength(2);
  expect(state.player.grid.filter(k=>k===kind)).toHaveLength(1);
  expect(arenaHandling(state.player.grid).condition).toBe('Limp drive');
  expect(arenaHandling(state.player.grid).maxSpeed).toBeLessThan(original.maxSpeed);
  let intact=newArena(design);
  for(let i=0;i<23;i++){
    state=stepArena(state,{...idle,throttle:1},.02);intact=stepArena(intact,{...idle,throttle:1},.02);
  }
  expect(state.player.body.x).toBeLessThan(intact.player.body.x);
});
it('can win the duel by disabling the bot core',()=>{
  let state=newArena(rolling());
  for(let i=0;i<230&&state.phase==='active';i++)state=stepArena(state,{...idle,pulse:true},.02);
  expect(state.phase).toBe('won');
  expect(state.bot.core).toBe(0);
});
