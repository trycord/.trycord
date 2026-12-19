import type { ScraplineStorage } from './scraplineHostStorage';

export type ScraplineConstructionPose={x:number;y:number;z:number;yaw:number;pitch:number};
export type ScraplineConstructionControls={
  readonly speed:number; readonly sensitivity:number; readonly repeat:number;
  readonly keys:Readonly<Record<'forward'|'back'|'left'|'right'|'rise'|'fall'|'boost'|'precision',string>>;
};
export const scraplineStartPose:Readonly<ScraplineConstructionPose>={x:0,y:2.55,z:5.7,yaw:Math.PI,pitch:.34};
export const scraplineDefaultControls:ScraplineConstructionControls={
  speed:6,sensitivity:1,repeat:5,
  keys:{forward:'KeyW',back:'KeyS',left:'KeyA',right:'KeyD',rise:'Space',fall:'ControlLeft',boost:'ShiftLeft',precision:'AltLeft'},
};
const finite=(n:unknown,fallback:number,min:number,max:number)=>typeof n==='number'&&Number.isFinite(n)?Math.min(max,Math.max(min,n)):fallback;
const validKey=/^(Key[A-Z]|Digit[0-9]|Space|ShiftLeft|ShiftRight|ControlLeft|ControlRight|AltLeft|AltRight|ArrowUp|ArrowDown|ArrowLeft|ArrowRight)$/;
const actions=Object.keys(scraplineDefaultControls.keys) as (keyof ScraplineConstructionControls['keys'])[];
const reserved=new Set(['KeyR','KeyQ','KeyE','KeyM','KeyX','KeyP','KeyZ','KeyY','KeyC','KeyV',...Array.from({length:10},(_,i)=>'Digit'+i)]);
export function normalizeScraplineControls(value:unknown):ScraplineConstructionControls{
  const c=value&&typeof value==='object'?value as Partial<ScraplineConstructionControls>:{};
  const keys={...scraplineDefaultControls.keys};
  if(c.keys&&typeof c.keys==='object'){
    const proposed=actions.map(k=>c.keys![k]);
    if(proposed.every(k=>typeof k==='string'&&validKey.test(k)&&!reserved.has(k))&&new Set(proposed).size===actions.length)
      for(const action of actions)keys[action]=c.keys[action];
  }
  return {speed:finite(c.speed,6,2,18),sensitivity:finite(c.sensitivity,1,.25,3),repeat:finite(c.repeat,5,0,14),keys};
}
export function readScraplineControls(storage:ScraplineStorage|null):ScraplineConstructionControls{
  try{return normalizeScraplineControls(JSON.parse(storage?.getItem('trycord.scrapline.construction.controls')??'null'));}
  catch{return scraplineDefaultControls;}
}
export function saveScraplineControls(storage:ScraplineStorage|null,controls:ScraplineConstructionControls){
  try{storage?.setItem('trycord.scrapline.construction.controls',JSON.stringify(normalizeScraplineControls(controls)));}catch{}
}

export function advanceScraplineConstruction(pose:ScraplineConstructionPose,keys:ReadonlySet<string>,dt:number,config:ScraplineConstructionControls){
  const k=config.keys;
  const forward=Number(keys.has(k.forward))-Number(keys.has(k.back));
  const strafe=Number(keys.has(k.right))-Number(keys.has(k.left));
  const rise=Number(keys.has(k.rise))-Number(keys.has(k.fall));
  if(!forward&&!strafe&&!rise)return false;
  const amount=Math.max(0,Math.min(.06,dt))*config.speed*(keys.has(k.precision)?.3:keys.has(k.boost)?2.35:1)/Math.hypot(forward,strafe,rise);
  const x=pose.x+(Math.sin(pose.yaw)*forward-Math.cos(pose.yaw)*strafe)*amount;
  const z=pose.z+(Math.cos(pose.yaw)*forward+Math.sin(pose.yaw)*strafe)*amount;
  pose.x=Math.max(-40,Math.min(40,x));pose.z=Math.max(-40,Math.min(40,z));
  pose.y=Math.max(-17,Math.min(37,pose.y+rise*amount));
  return amount>0;
}
export function turnScraplineConstruction(pose:ScraplineConstructionPose,dx:number,dy:number,sensitivity:number){
  const rate=sensitivity*.0023;
  pose.yaw=(pose.yaw-Math.max(-1000,Math.min(1000,dx))*rate)%(Math.PI*2);
  pose.pitch=Math.max(-1.565,Math.min(1.565,pose.pitch+Math.max(-1000,Math.min(1000,dy))*rate));
}
export function lookScraplineConstruction(pose:ScraplineConstructionPose){
  return {x:Math.sin(pose.yaw)*Math.cos(pose.pitch),y:-Math.sin(pose.pitch),z:Math.cos(pose.yaw)*Math.cos(pose.pitch)};
}
