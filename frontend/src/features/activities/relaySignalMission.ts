import type {Face,Vec} from './relayModels';

export const SIGNAL_MAP='ember-yard', SIGNAL_TIME=95;
export const SIGNAL_OBJECTIVES=[
  {name:'North uplink',x:170,z:115,hold:1.55},
  {name:'East uplink',x:424,z:113,hold:1.85},
  {name:'Extraction pad',x:639,z:177,hold:1.25},
] as const;
export const SIGNAL_GUARDS=[{x:191,z:158},{x:401,z:110},{x:588,z:221}] as const;
const SCALE=.025,RADIUS=1.36;
export type SignalOutcome='recovered'|'timeout'|'interference';
export type SignalMission={stage:number;integrity:number;progress:number;charging:boolean;exposed:boolean;outcome:SignalOutcome|null};
export const newSignalMission=():SignalMission=>({stage:0,integrity:100,progress:0,charging:false,exposed:false,outcome:null});
export const currentSignalObjective=(m:SignalMission)=>SIGNAL_OBJECTIVES[m.stage];
export function signalDistance(m:SignalMission,player:Vec){
  const goal=currentSignalObjective(m);
  return goal?Math.hypot(goal.x*SCALE-player.x,goal.z*SCALE-player.z):Infinity;
}
const inRange=(m:SignalMission,p:Vec)=>signalDistance(m,p)<=RADIUS&&Math.abs(p.y-1.55)<=.8;
export function armSignal(m:SignalMission,player:Vec){
  if(m.outcome||m.charging||!inRange(m,player))return false;
  m.charging=true;return true;
}
export function tickSignal(m:SignalMission,remaining:number,dt:number,player:Vec,exposed:boolean){
  if(m.outcome)return;
  m.exposed=exposed;
  if(remaining<=0){m.outcome='timeout';return;}
  if(exposed)m.integrity=Math.max(0,m.integrity-10*dt);
  if(m.integrity<=0){m.outcome='interference';return;}
  if(!m.charging)return;
  const goal=currentSignalObjective(m);
  if(!goal||!inRange(m,player)){m.charging=false;m.progress=0;return;}
  m.progress+=dt;
  if(m.progress>=goal.hold){
    m.stage++;m.charging=false;m.progress=0;
    if(m.stage===SIGNAL_OBJECTIVES.length)m.outcome='recovered';
  }
}
export function signalView(m:SignalMission,player:Vec,yaw:number){
  const distance=signalDistance(m,player),goal=currentSignalObjective(m);
  const targetYaw=goal?Math.atan2(goal.x*SCALE-player.x,goal.z*SCALE-player.z):yaw;
  return {stage:m.stage,name:goal?.name??'Extraction pad',integrity:Math.ceil(m.integrity),charging:m.charging,
    ready:inRange(m,player)&&!m.charging,progress:goal?Math.min(100,Math.floor(m.progress/goal.hold*20)*5):100,
    metres:Number.isFinite(distance)?Math.max(1,Math.round(distance)):0,
    bearing:Math.round(((targetYaw-yaw+3*Math.PI)%(Math.PI*2)-Math.PI)*6/Math.PI),exposed:m.exposed,outcome:m.outcome};
}
export function signalObjectiveFaces(m:SignalMission):Face[]{
  return SIGNAL_OBJECTIVES.flatMap((goal,index)=>{
    const x=goal.x*SCALE,z=goal.z*SCALE;
    const color=index===m.stage?'#ffcd85':index<m.stage?'#71ccb8':'#637687';
    const ring=(angle:number,r:number,y:number):Vec=>({x:x+Math.cos(angle)*r,y,z:z+Math.sin(angle)*r});
    const geometry:Face[]=[];
    for(let i=0;i<8;i++){
      const a=i/4*Math.PI,b=(i+1)/4*Math.PI;
      geometry.push({points:[ring(a,.96,.029),ring(b,.96,.029),ring(b,.85,.029),ring(a,.85,.029)],color,emissive:true});
      if(index===2)continue;
      geometry.push({points:[ring(a,.27,.03),ring(b,.27,.03),ring(b,.16,.95),ring(a,.16,.95)],color:i%2?'#3c4c58':'#697784'},
        {points:[ring(a,.18,.99),ring(b,.18,.99),ring(b,.148,1.31),ring(a,.148,1.31)],color,emissive:true});
    }
    return geometry;
  });
}
