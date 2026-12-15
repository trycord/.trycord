export type Point={x:number;y:number};
export type Stations={helm:'pilot'|'crew'; systems:'engineer'|'crew'};
export type ShipPower='drive'|'shields'|'cooling';
export type BridgeInput={x:number;y:number;recover:boolean;power:ShipPower;stations:Stations};
export type BridgeState={
  time:number; pos:Point; velocity:Point; heat:number; hull:number; power:ShipPower;
  stage:'outbound'|'return'|'won'|'lost'; recovery:number; reason:string;
};
export const HARBOR={x:102,y:236};
export const POD={x:692,y:136};
export const ASTEROIDS=[{x:295,y:165,r:48},{x:395,y:280,r:67},{x:523,y:137,r:44}];
export const RADIATION={x:597,y:166,r:141};
export const LIMIT=90;
const HULL_RADIUS=12;
const ROUTE=[HARBOR,{x:198,y:222},{x:219,y:65},{x:560,y:51},{x:645,y:104},POD];
const clamp=(n:number,min:number,max:number)=>Math.min(max,Math.max(min,n));
const dist=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.y-b.y);
const point=(x:number,y:number):Point=>({x,y});

export function bridgeMission():BridgeState{
  return {time:0,pos:{...HARBOR},velocity:point(0,0),heat:17,hull:100,power:'drive',
    stage:'outbound',recovery:0,reason:''};
}

function crewWaypoint(state:BridgeState):Point{
  const path=state.stage==='return'?[...ROUTE].reverse():ROUTE;
  // Segment selection uses route projection, to resume safely after piloting by hand.
  let best=Infinity,index=0,bestT=0;
  for(let i=0;i<path.length-1;i++){
    const a=path[i]!,b=path[i+1]!,dx=b.x-a.x,dy=b.y-a.y;
    const t=clamp(((state.pos.x-a.x)*dx+(state.pos.y-a.y)*dy)/(dx*dx+dy*dy),0,1);
    const d=dist(state.pos,point(a.x+dx*t,a.y+dy*t));
    if(d<best){best=d;index=i;bestT=t;}
  }
  return path[Math.min(path.length-1,index+(bestT>.91?2:1))]!;
}
function crewSteering(state:BridgeState):Point{
  const target=crewWaypoint(state);
  const x=target.x-state.pos.x,y=target.y-state.pos.y,d=Math.hypot(x,y);
  const goal=state.stage==='return'?HARBOR:POD;
  return d<2 || dist(state.pos,goal)<15 ? point(0,0):point(x/d,y/d);
}

export function tickBridge(s:BridgeState,input:BridgeInput,dt:number):BridgeState{
  if(s.stage==='won'||s.stage==='lost'||!Number.isFinite(dt)||dt<=0)return s;
  dt=Math.min(.05,dt);
  const radiation=dist(s.pos,RADIATION)<RADIATION.r;
  const power=input.stations.systems==='engineer'?input.power:
    s.heat>70?'cooling':radiation?'shields':s.heat>49?'cooling':'drive';
  let steer=input.stations.helm==='pilot'?input:crewSteering(s);
  const thrust=Math.min(1,Math.hypot(steer.x,steer.y));
  if(thrust>0)steer=point(steer.x/Math.max(1,Math.hypot(steer.x,steer.y)),steer.y/Math.max(1,Math.hypot(steer.x,steer.y)));
  const drive=(power==='drive'?148:power==='shields'?95:72)*(s.heat>=82?.58:1)*(s.hull<35?.76:1);
  const response=1-Math.exp(-dt*3.1);
  let velocity=point(s.velocity.x+(steer.x*drive-s.velocity.x)*response,s.velocity.y+(steer.y*drive-s.velocity.y)*response);
  let pos=point(clamp(s.pos.x+velocity.x*dt,18,782),clamp(s.pos.y+velocity.y*dt,18,342));
  let damage=0;
  const asteroid=ASTEROIDS.find(body=>dist(pos,body)<body.r+HULL_RADIUS);
  if(asteroid){
    const d=Math.max(1,dist(asteroid,pos)),nx=(pos.x-asteroid.x)/d,ny=(pos.y-asteroid.y)/d;
    const toward=Math.min(0,velocity.x*nx+velocity.y*ny);
    damage=Math.abs(toward)*(power==='shields'?.14:.29);
    velocity=point(velocity.x-toward*1.6*nx,velocity.y-toward*1.6*ny);
    pos=point(asteroid.x+nx*(asteroid.r+HULL_RADIUS+.1),asteroid.y+ny*(asteroid.r+HULL_RADIUS+.1));
  }
  const heat=clamp(s.heat+dt*((radiation?(power==='shields'?3:15):0)+(power==='drive'?12:4)*thrust-
    (power==='cooling'?28:power==='shields'?8:5)),0,100);
  if(radiation)damage+=dt*(power==='shields'?.25:2.7);
  if(heat>=90)damage+=dt*(heat>=98?12:5);
  const hull=clamp(s.hull-damage,0,100),time=s.time+dt;
  const stopped=Math.hypot(velocity.x,velocity.y)<24;
  let stage:BridgeState['stage']=s.stage,recovery=0,reason='';
  if(hull<=0||time>=LIMIT){stage='lost';reason=hull<=0?'Hull integrity lost.':'The debris corridor closed.';}
  else if(stage==='outbound'&&stopped&&dist(pos,POD)<30&&(input.recover||input.stations.helm==='crew')){
    recovery=s.recovery+dt;
    if(recovery>=2.2){stage='return';recovery=2.2;}
  }else if(stage==='return'){
    recovery=2.2;
    if(dist(pos,HARBOR)<30&&stopped){stage='won';reason='Survivors delivered to safe harbor.';}
  }
  return {time,stage,pos,velocity,heat,hull,power,recovery,reason};
}
