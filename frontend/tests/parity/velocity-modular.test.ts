import {expect,it} from 'vitest';
import {editBuild,inspectBuild,moveBuildCursor,newBuild,newLab,stepLab,type Build} from '../../src/features/activities/velocityModular';
const fit=(grid:Build,index:number,kind:'wheel'|'hover'|'cell'|'frame')=>editBuild(grid,index,kind)!;
const rolling=()=>fit(fit(newBuild(),23,'wheel'),25,'wheel');
const floating=()=>fit(fit(fit(newBuild(),23,'hover'),25,'hover'),17,'cell');
it('rejects disconnection, diagonal placement, and removal of the core',()=>{
  let craft=fit(newBuild(),25,'frame');
  craft=fit(craft,26,'wheel');
  expect(editBuild(craft,25,null)).toBeNull();
  expect(editBuild(craft,24,null)).toBeNull();
  expect(editBuild(craft,16,'frame')).toBeNull();
  expect(editBuild(craft,26,null)?.[26]).toBeNull();
});
it('balances power, mass and meaningful wheel versus hover handling',()=>{
  const wheels=inspectBuild(rolling()), hover=inspectBuild(floating());
  expect(wheels.ready).toBe(true);
  expect(hover.ready).toBe(true);
  expect(inspectBuild(fit(fit(newBuild(),23,'hover'),25,'hover')).ready).toBe(false);
  expect(wheels.grip).toBeGreaterThan(hover.grip);
  expect(hover.maxSpeed).toBeGreaterThan(wheels.maxSpeed);
  let a=newLab(),b=newLab();
  for(let i=0;i<20;i++){a=stepLab(a,wheels,{throttle:1,turn:0},.02);b=stepLab(b,hover,{throttle:1,turn:0},.02);}
  expect(b.x).toBeGreaterThan(a.x);
});
it('drives an assembled craft through a marker but blocks collision and time expiry',()=>{
  const info=inspectBuild(rolling());
  let state=newLab();
  for(let i=0;i<130;i++)state=stepLab(state,info,{throttle:1,turn:0},.02);
  expect(state.next).toBe(1);
  const wall={...newLab(),x:260,y:110,vx:100};
  expect(stepLab(wall,info,{throttle:1,turn:0},.05).bumped).toBe(true);
  const expired={...state,seconds:0};
  expect(stepLab(expired,info,{throttle:1,turn:0},.02)).toBe(expired);
});

it('provides bounded grid movement and atomic mirrored edits',()=>{
  expect(moveBuildCursor(0,'arrowleft')).toBe(0);
  expect(moveBuildCursor(23,'arrowright')).toBe(25);
  expect(moveBuildCursor(25,'arrowleft')).toBe(23);
  const initial=newBuild();
  expect(editBuild(initial,22,'wheel',true)).toBeNull();
  const mirrored=editBuild(initial,23,'wheel',true)!;
  expect(mirrored[23]).toBe('wheel');
  expect(mirrored[25]).toBe('wheel');
  expect(initial[23]).toBeNull();
  expect(editBuild(mirrored,25,null,true)).toEqual(initial);
});
