import {editBuild,inspectBuild,LAB_CORE,LAB_GRID,labObstacles,newBuild,newLab,stepLab,type Build,type LabState,type ModuleKind} from './velocityModular';

export const arenaModuleSize=8;
type Contact={x:number;y:number};
type Craft={body:LabState;grid:Build;core:number;nextPulse:number};
type Pulse={from:Contact;to:Contact;expires:number;team:'player'|'bot';hit:boolean};
export type ArenaState={player:Craft;bot:Craft;seconds:number;elapsed:number;impact?:string;lastLost?:ModuleKind;
  pulses:Pulse[];phase:'active'|'won'|'lost'|'time'};
type ArenaInput={throttle:number;turn:number;pulse:boolean};

const botBuild=()=>{
  const base=newBuild();
  return editBuild(editBuild(editBuild(base,23,'wheel')!,25,'wheel')!,17,'frame')!;
};
export function newArena(blueprint:Build):ArenaState{
  return {player:{body:newLab(),grid:[...blueprint],core:2,nextPulse:0},
    bot:{body:{...newLab(),x:410,angle:Math.PI},grid:botBuild(),core:2,nextPulse:1.55},
    seconds:36,elapsed:0,pulses:[],phase:'active'};
}

export function arenaHandling(grid:Build){
  const stats=inspectBuild(grid),movement=stats.wheels+stats.hover;
  const multiplier=movement===0?0:Math.min(1,movement/2)*Math.min(1,stats.power/Math.max(1,stats.draw));
  const radius=grid.reduce((a,kind,index)=>kind?Math.max(a,
    Math.hypot(index%LAB_GRID-3,Math.floor(index/LAB_GRID)-3)*arenaModuleSize+4):a,8);
  return {...stats,ready:multiplier>0,radius,maxSpeed:stats.maxSpeed*multiplier,
    acceleration:stats.acceleration*multiplier,condition:multiplier===0?'Drive offline':multiplier<1?'Limp drive':'Drive nominal'};
}

function coverTime(a:Contact,b:Contact){
  let limit=Infinity;
  for(const o of labObstacles){
    const span=[0,1];
    let crossed=true;
    for(const [from,to,min,max] of [[a.x,b.x,o.x,o.x+o.w],[a.y,b.y,o.y,o.y+o.h]] as const){
      const delta=to-from;
      if(Math.abs(delta)<.00001){if(from<min||from>max)crossed=false;continue;}
      const l=(min-from)/delta,r=(max-from)/delta;
      span[0]=Math.max(span[0]!,Math.min(l,r));
      span[1]=Math.min(span[1]!,Math.max(l,r));
      if(span[0]!>span[1]!)crossed=false;
    }
    if(crossed)limit=Math.min(limit,span[0]!);
  }
  return limit;
}

function damage(craft:Craft,from:Contact){
  const {body,grid}=craft,dx=from.x-body.x,dy=from.y-body.y,c=Math.cos(body.angle),s=Math.sin(body.angle);
  const x=dx*c+dy*s,y=-dx*s+dy*c;
  let index=LAB_CORE,nearest=0;
  for(let i=0;i<grid.length;i++){
    if(i===LAB_CORE||!grid[i])continue;
    const dx=i%LAB_GRID-3,dy=Math.floor(i/LAB_GRID)-3;
    const score=x*dx+y*dy;
    if(score>nearest){nearest=score;index=i;}
  }
  if(index===LAB_CORE)return {craft:{...craft,core:craft.core-1},lost:undefined,point:{x:body.x,y:body.y}};
  const next=grid.slice();next[index]=null;
  const open=[LAB_CORE],connected=new Set<number>();
  while(open.length){
    const i=open.pop()!;
    if(connected.has(i))continue;
    connected.add(i);
    for(const neighbor of [i%LAB_GRID>0?i-1:-1,i%LAB_GRID<LAB_GRID-1?i+1:-1,i-LAB_GRID,i+LAB_GRID])
      if(next[neighbor]&&!connected.has(neighbor))open.push(neighbor);
  }
  const trimmed=next.map((kind,i)=>connected.has(i)?kind:null);
  const localX=(index%LAB_GRID-3)*arenaModuleSize,localY=(Math.floor(index/LAB_GRID)-3)*arenaModuleSize;
  return {craft:{...craft,grid:trimmed},lost:grid[index]??undefined,
    point:{x:body.x+localX*c-localY*s,y:body.y+localX*s+localY*c}};
}
const range=375;
function contact(a:Craft,b:Craft){
  const dx=b.body.x-a.body.x,dy=b.body.y-a.body.y,distance=Math.hypot(dx,dy);
  return distance>1&&distance<=range&&Math.cos(a.body.angle)*dx+Math.sin(a.body.angle)*dy>=distance*.90&&
    coverTime(a.body,b.body)>1;
}
function drive(craft:Craft,input:Omit<ArenaInput,'pulse'>,dt:number){
  const handling=arenaHandling(craft.grid);
  // Markers belong only to the non-combat drill. Keep their counters outside
  // the arena while reusing exactly the same motion and barrier rules.
  if(!handling.ready)return {...craft,body:{...craft.body,vx:0,vy:0,angle:craft.body.angle+input.turn*.9*dt}};
  return {...craft,body:stepLab({...craft.body,seconds:40,next:0},handling,input,dt)};
}
export function stepArena(state:ArenaState,input:ArenaInput,seconds:number):ArenaState{
  if(state.phase!=='active'||!Number.isFinite(seconds)||seconds<=0)return state;
  const dt=Math.min(.05,seconds),elapsed=state.elapsed+dt;
  let player=drive(state.player,input,dt),bot=state.bot,impact=state.impact,lastLost=state.lastLost;
  const bearing=Math.atan2(player.body.y-bot.body.y,player.body.x-bot.body.x);
  const diff=bearing-bot.body.angle;
  const turn=Math.max(-1,Math.min(1,Math.atan2(Math.sin(diff),Math.cos(diff))*2));
  const distance=Math.hypot(player.body.x-bot.body.x,player.body.y-bot.body.y);
  bot=drive(bot,{turn,throttle:distance>175 ? .72 : distance<100 ? -.45 : 0},dt);
  const pulses=state.pulses.filter(p=>p.expires>elapsed);
  if(input.pulse&&elapsed>=player.nextPulse){
    player={...player,nextPulse:elapsed+.44};
    const hit=contact(player,bot);
    const outcome=hit?damage(bot,player.body):null;
    const deltaX=Math.cos(player.body.angle)*range,deltaY=Math.sin(player.body.angle)*range;
    const end={x:player.body.x+deltaX,y:player.body.y+deltaY};
    const stop=Math.min(1,coverTime(player.body,end));
    const to=outcome?.point??{x:player.body.x+deltaX*stop,y:player.body.y+deltaY*stop};
    pulses.push({from:player.body,to,expires:elapsed+.19,team:'player',hit});
    if(outcome){bot=outcome.craft;impact=outcome.lost?'Bot lost '+outcome.lost:'Bot core tagged';}
  }
  if(bot.core>0&&elapsed>=bot.nextPulse&&contact(bot,player)){
    bot={...bot,nextPulse:elapsed+2.7};
    const outcome=damage(player,bot.body);
    player=outcome.craft;
    impact=outcome.lost?'You lost '+outcome.lost:'Your core was tagged';
    lastLost=outcome.lost??lastLost;
    pulses.push({from:bot.body,to:outcome.point,expires:elapsed+.19,team:'bot',hit:true});
  }
  const remaining=Math.max(0,state.seconds-dt);
  return {player,bot,seconds:remaining,elapsed,pulses,impact,lastLost,
    phase:bot.core<=0?'won':player.core<=0?'lost':remaining===0?'time':'active'};
}
