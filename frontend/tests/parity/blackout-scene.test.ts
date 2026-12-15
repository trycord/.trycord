import {expect,it} from 'vitest';
import {createScenario,projectScenario,ROOMS,type RoomId} from '../../../backend/src/services/activities/blackout/scenario.mjs';
import {blackoutCanStand,blackoutCoverCamera,blackoutStart,buildBlackoutScene,lightBlackoutScene,type BlackoutScene} from '../../src/features/activities/blackoutScene';

const ids=Object.keys(ROOMS) as RoomId[];
const fresh=()=>createScenario({seed:15,companion:'none'});
function walkableNear(scene:BlackoutScene,x:number,z:number,r=.65){
  const scan:[number,number][]=[[0,0]],seen=new Set(['0:0']);
  for(let i=0;i<scan.length;i++){
    const [ix,iz]=scan[i]!,px=ix/5,pz=iz/5;
    if(Math.hypot(x-px,z-pz)<=r)return true;
    for(const [a,b] of [[ix+1,iz],[ix-1,iz],[ix,iz+1],[ix,iz-1]] as const){
      const key=a+':'+b;
      if(!seen.has(key)&&blackoutCanStand(scene,a/5,b/5)){
        seen.add(key);scan.push([a,b]);
      }
    }
  }
  return false;
}

it('builds eleven distinct interior floor plans with room-local, accessible passage mouths',()=>{
  const geometry=new Set<string>();
  for(const id of ids){
    const view=projectScenario({...fresh(),player:id});
    const scene=buildBlackoutScene(view);
    expect(scene.exits.map(({room,blocked})=>({room,blocked}))).toEqual(view.exits);
    expect(new Set(scene.exits.map(e=>e.yaw)).size).toBe(scene.exits.length);
    expect(scene.faces.length).toBeGreaterThan(100);
    expect(scene.faces.length).toBeLessThan(520);
    expect(blackoutCanStand(scene,0,0)).toBe(true);
    for(const exit of scene.exits){
      const arrival=blackoutStart(scene,exit.room);
      expect(blackoutCanStand(scene,arrival.player.x,arrival.player.z)).toBe(true);
      expect(walkableNear(scene,exit.at.x,exit.at.z,.85)).toBe(true);
      expect(Math.abs(arrival.yaw-exit.yaw)).toBeCloseTo(Math.PI);
    }
    expect(scene.exits.some(exit=>exit.yaw===blackoutStart(scene).yaw)).toBe(true);
    geometry.add(JSON.stringify(scene.solids)+':'+scene.faces.length);
  }
  expect(geometry.size).toBe(ids.length);
});

it('links the real dark-room lamp to beam illumination without changing geometry',()=>{
  const view=projectScenario({...fresh(),player:'locker'});
  const dark=buildBlackoutScene(view),scene=buildBlackoutScene({...view,lamp:true});
  const camera=blackoutStart(scene);
  expect(lightBlackoutScene(dark,camera)).toBe(dark.faces);
  const lit=lightBlackoutScene(scene,camera);
  expect(lightBlackoutScene(scene,camera)).toBe(lit);
  const reversed=lightBlackoutScene(scene,{...camera,yaw:camera.yaw+Math.PI});
  expect(lit.length).toBe(dark.faces.length);
  expect(lit.some((f,i)=>f.color!==dark.faces[i]!.color)).toBe(true);
  expect(lit.map(f=>f.color)).not.toEqual(reversed.map(f=>f.color));
  expect(lit.map(f=>f.points)).toEqual(dark.faces.map(f=>f.points));
  expect(blackoutCanStand(dark,11,0)).toBe(false);
  expect(blackoutCanStand(dark,0,Infinity)).toBe(false);
});

it('has reachable physical blind sides and only exposes a use anchor for an actual interaction',()=>{
  for(const id of ids){
    const view=projectScenario({...fresh(),player:id});
    const scene=buildBlackoutScene(view);
    expect(!!scene.interaction).toBe(!!view.interaction);
    const camera=blackoutCoverCamera(scene);
    expect(!!camera).toBe(ROOMS[id].cover);
    if(camera){
      expect(camera.player.y).toBeLessThan(1.0);
      expect(blackoutCanStand(scene,camera.player.x,camera.player.z)).toBe(true);
      expect(blackoutCanStand(scene,camera.player.x,1.9)).toBe(false);
      expect(walkableNear(scene,camera.player.x,camera.player.z)).toBe(true);
    }
    if(scene.interaction)expect(walkableNear(scene,scene.interaction.x,scene.interaction.z,1.65)).toBe(true);
  }
});

it('only paints a Wisp when projection publishes a sighting and locates it in the correct passage',()=>{
  const base=projectScenario({...fresh(),player:'rotunda'});
  const scene=buildBlackoutScene({...base,threatCue:{kind:'sighted',room:'locker',mode:'pursue'}});
  const doorway=scene.exits.find(e=>e.room==='locker')!;
  expect(scene.wisp!.z).toBeLessThan(doorway.at.z);
  expect(scene.faces.length).toBeGreaterThan(buildBlackoutScene({...base,threatCue:{kind:'spotter',room:'locker'}}).faces.length);
  expect(buildBlackoutScene({...base,threatCue:{kind:'nearby'}}).wisp).toBeNull();
  expect(buildBlackoutScene({...base,threatCue:{kind:'spotter',room:'locker'}}).wisp).toBeNull();
  expect(buildBlackoutScene({...base,threatCue:{kind:'sighted',room:'rotunda',mode:'search'}}).wisp).not.toBeNull();
});
