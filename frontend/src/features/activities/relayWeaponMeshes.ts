import type { Tagger } from './relayModels';

export type MeshFace = { points:{x:number;y:number;z:number}[]; color:string; vertexNormals?:readonly {x:number;y:number;z:number}[] };
type P = readonly [number,number];
type Skin = 'shell'|'frame'|'edge'|'inset'|'signal';
type Part = readonly [Skin,number,number,readonly P[]];
type Finish = readonly [side:string,rim:string,top:string,shadow:string];
const palettes = {
  shell:['#c9c7bc','#ded9c8','#f4e9d5','#858582'],
  frame:['#394450','#57636d','#77828a','#20262e'],
  edge:['#737d83','#9a9f9e','#b6bbb6','#454d55'],
  inset:['#212832','#3b444e','#596673','#11161e'],
  amber:['#db6541','#ff9664','#ffd198','#822e28'],
  blue:['#62a6ca','#83d9ef','#d0f9ff','#325a74'],
} as const satisfies Record<string,Finish>;

function turn(a:P,b:P,c:P) {return (b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);}
function ccw(outline:readonly P[]) {
  const twice=outline.reduce((sum,[x,y],i)=>{const [u,v]=outline[(i+1)%outline.length]!;return sum+x*v-y*u;},0);
  return twice>=0?[...outline]:[...outline].reverse();
}
function triangulate(outline:readonly P[]) {
  const ids=outline.map((_,i)=>i), out:number[][]=[];
  while(ids.length>3){
    let clipped=false;
    for(let i=0;i<ids.length;i++){
      const a=ids[(i+ids.length-1)%ids.length]!, b=ids[i]!, c=ids[(i+1)%ids.length]!;
      const v=outline[a]!,w=outline[b]!,x=outline[c]!;
      if(turn(v,w,x)<=1e-8)continue;
      if(ids.some(j=>j!==a&&j!==b&&j!==c&&turn(v,w,outline[j]!)>=-1e-8&&turn(w,x,outline[j]!)>=-1e-8&&turn(x,v,outline[j]!)>=-1e-8))continue;
      out.push([a,b,c]);ids.splice(i,1);clipped=true;break;
    }
    if(!clipped)throw new Error('Invalid Relay art contour');
  }
  if(ids.length===3)out.push(ids);
  return out;
}
const point=(x:number,y:number,z:number)=>({x,y,z});

// Extruded contour sculpture for original closed fictional game props.
// Coordinates are stylized art-space, with no simulation or mechanical use.
function shell(outline:readonly P[],mid:number,half:number,finish:Finish):MeshFace[]{
  const profile=ccw(outline);
  const x0=profile.reduce((s,p)=>s+p[0],0)/profile.length;
  const y0=profile.reduce((s,p)=>s+p[1],0)/profile.length;
  const width=Math.max(...profile.map(p=>p[0]))-Math.min(...profile.map(p=>p[0]));
  const height=Math.max(...profile.map(p=>p[1]))-Math.min(...profile.map(p=>p[1]));
  const bevel=Math.min(.025,half*.48,width*.1,height*.14);
  const ring=(z:number,trim:boolean)=>profile.map(([x,y])=>point(
    trim?x+(x0-x)*bevel*2/width:x,trim?y+(y0-y)*bevel*2/height:y,z,
  ));
  // Thin printed/inset panels do not pay for bevel bands.
  const rings=mid ? [ring(mid-half,false),ring(mid+half,false)] :
    [ring(mid-half,true),ring(mid-half+bevel,false),ring(mid+half-bevel,false),ring(mid+half,true)];
  const caps=profile.every((a,i)=>turn(a,profile[(i+1)%profile.length]!,profile[(i+2)%profile.length]!)>1e-8)
    ? [profile.map((_,i)=>i)] : triangulate(profile);
  const faces:MeshFace[]=[];
  for(const cap of caps){
    faces.push({points:[...cap].reverse().map(i=>rings[0]![i]!),color:finish[0]});
    faces.push({points:cap.map(i=>rings.at(-1)![i]!),color:finish[0]});
  }
  for(let level=0;level<rings.length-1;level++){
    const a=rings[level]!,b=rings[level+1]!;
    for(let i=0;i<a.length;i++){
      const j=(i+1)%a.length!;
      const dx=profile[j]![0]-profile[i]![0];
      faces.push({points:[a[i]!,a[j]!,b[j]!,b[i]!],color:dx<-.02?finish[2]:dx>.02?finish[3]:finish[1]});
    }
  }
  return faces;
}
const one=(skin:Skin,depth:number,outer:readonly P[]):Part=>[skin,0,depth,outer];
const faces=(skin:Skin,z:number,outline:readonly P[]):Part[]=>[[skin,z,.018,outline],[skin,-z,.018,outline]];

// Five individually drawn silhouettes. Breaks in the outline, recognizable
// panel stacks, and positive/negative space do the work before any team tint.
const body:Record<Tagger,Part[]>={
  sidearm:[
    one('frame',.194,[[-1.11,.20],[-.99,.04],[-.65,-.04],[-.49,-.13],[-.10,-.13],[.20,-.06],[.77,-.06],[1.10,.08],[1.11,.21],[.96,.28],[-.99,.29]]),
    one('shell',.215,[[-1.23,.22],[-1.14,.36],[-.65,.43],[.37,.37],[.89,.32],[1.10,.21],[.84,.12],[-.94,.13]]),
    one('inset',.148,[[-1.00,.07],[-.67,.07],[-.45,-.05],[-.51,-.22],[-.66,-.41],[-.76,-.70],[-1.02,-.64],[-1.08,-.52],[-.98,-.19]]),
    one('edge',.171,[[-1.08,-.51],[-.93,-.62],[-.74,-.62],[-.74,-.73],[-.96,-.76],[-1.08,-.67]]),
    ...faces('inset',.219,[[-1.03,.22],[-.81,.30],[-.48,.29],[-.39,.23],[-.5,.18],[-.97,.18]]),
    ...faces('signal',.241,[[-.91,.197],[-.78,.242],[-.55,.238],[-.49,.205],[-.55,.19],[-.86,.19]]),
    ...faces('edge',.208,[[.25,.04],[.69,.06],[.85,.13],[.62,.16],[.27,.14],[.18,.09]]),
  ],
  compact:[
    one('frame',.231,[[-1.55,.17],[-1.32,.32],[-.91,.26],[-.61,.12],[.92,.17],[1.39,.23],[1.42,.09],[1.19,-.01],[.46,-.08],[-.42,-.10],[-.77,-.06],[-1.17,.03],[-1.54,-.03]]),
    one('shell',.270,[[-1.04,.22],[-.87,.39],[-.51,.44],[.28,.36],[.57,.27],[.71,.12],[.47,-.02],[-.21,-.055],[-.67,.015],[-.91,.105]]),
    one('inset',.18,[[-.91,.085],[-.58,.018],[-.51,-.14],[-.73,-.37],[-.81,-.65],[-1.03,-.57],[-1.11,-.45],[-1,-.17]]),
    one('edge',.18,[[-.02,.04],[.34,.04],[.30,-.20],[.27,-.55],[.13,-.65],[-.09,-.61],[-.22,-.48],[-.11,-.28]]),
    one('inset',.195,[[.71,.23],[1.18,.24],[1.43,.199],[1.43,.126],[1.17,.065],[.62,.073],[.65,.17]]),
    ...faces('inset',.282,[[-.79,.215],[-.64,.286],[-.17,.26],[.08,.18],[-.08,.14],[-.68,.145]]),
    ...faces('signal',.302,[[-.65,.18],[-.54,.223],[-.26,.209],[-.18,.18],[-.23,.164],[-.64,.159]]),
    ...faces('edge',.201,[[-1.48,.15],[-1.17,.14],[-1.09,.09],[-1.24,.059],[-1.43,.066]]),
  ],
  carbine:[
    one('inset',.164,[[-2.08,.06],[-1.81,.29],[-1.13,.21],[-.96,.09],[-.99,-.025],[-1.48,-.01],[-1.82,-.36],[-2.05,-.33]]),
    one('edge',.153,[[-1.97,-.24],[-1.83,-.33],[-1.59,-.19],[-1.36,-.073],[-1.28,-.117],[-1.53,-.30],[-1.81,-.43],[-2.02,-.39]]),
    one('frame',.236,[[-1.36,.18],[-1.06,.36],[-.32,.39],[.25,.32],[.55,.26],[1.50,.27],[1.54,.16],[2.12,.28],[2.12,.19],[1.61,.12],[1.53,.005],[.94,.026],[.63,-.04],[.21,-.11],[-.60,-.11],[-1.10,-.03],[-1.34,.035]]),
    one('shell',.281,[[-1.18,.29],[-.87,.43],[-.30,.42],[.20,.38],[.53,.29],[.45,.14],[.19,.084],[-.54,.075],[-.90,.12]]),
    one('inset',.156,[[-1.01,.07],[-.74,-.02],[-.52,-.13],[-.65,-.31],[-.78,-.63],[-1.02,-.61],[-1.09,-.43],[-.99,-.20]]),
    one('edge',.170,[[-.34,.02],[.13,.023],[.25,-.16],[.18,-.46],[-.01,-.66],[-.35,-.65],[-.55,-.56],[-.32,-.36]]),
    one('shell',.206,[[.56,.307],[.87,.347],[1.37,.353],[1.53,.297],[1.59,.204],[1.42,.185],[.91,.168],[.65,.185],[.51,.22]]),
    ...faces('inset',.289,[[-.91,.229],[-.75,.327],[-.04,.315],[.19,.242],[.05,.184],[-.75,.173]]),
    ...faces('signal',.310,[[-.73,.218],[-.59,.273],[-.25,.261],[-.16,.226],[-.24,.207],[-.66,.196]]),
    ...faces('inset',.214,[[.76,.233],[.98,.275],[1.43,.276],[1.44,.245],[1.33,.219],[.76,.21]]),
  ],
  bullpup:[
    one('inset',.225,[[-1.64,.32],[-1.56,.42],[-1.13,.42],[-.90,.33],[-.19,.34],[.11,.22],[.56,.19],[1.63,.285],[1.64,.171],[1.18,.11],[.87,.035],[.33,.01],[.12,-.07],[-.67,-.16],[-1.12,-.20],[-1.53,-.14],[-1.64,-.041]]),
    one('shell',.312,[[-1.44,.29],[-1.18,.47],[-.73,.51],[-.43,.495],[-.19,.38],[.26,.31],[.40,.21],[.11,.12],[-.32,.08],[-.71,.03],[-1.25,.039],[-1.44,.10]]),
    one('frame',.195,[[-.40,.056],[-.06,-.015],[.12,-.09],[.04,-.26],[-.14,-.38],[-.28,-.64],[-.49,-.57],[-.60,-.41],[-.45,-.24]]),
    one('edge',.192,[[-1.23,.069],[-.77,.028],[-.62,-.11],[-.72,-.34],[-.83,-.53],[-1.11,-.46],[-1.22,-.36],[-1.20,-.2]]),
    one('shell',.189,[[.38,.249],[.67,.305],[1.40,.356],[1.57,.31],[1.64,.27],[1.58,.188],[1.25,.148],[.85,.156],[.52,.157]]),
    ...faces('inset',.325,[[-1.26,.21],[-1.08,.35],[-.63,.35],[-.39,.248],[-.53,.184],[-1.18,.167]]),
    ...faces('signal',.345,[[-1.13,.219],[-1.03,.275],[-.69,.273],[-.60,.237],[-.68,.219],[-1.08,.197]]),
    ...faces('frame',.204,[[.58,.236],[.74,.269],[1.23,.276],[1.37,.259],[1.30,.218],[.81,.189],[.59,.200]]),
  ],
  scout:[
    one('inset',.147,[[-2.12,.06],[-1.93,.27],[-1.44,.23],[-1.21,.11],[-1.04,.095],[-1.03,-.015],[-1.36,-.065],[-1.58,-.265],[-1.96,-.356],[-2.09,-.24]]),
    one('shell',.215,[[-1.47,.135],[-1.18,.34],[-.25,.35],[.27,.332],[.61,.27],[.56,.15],[.31,.10],[-.20,.01],[-1.05,.06],[-1.37,.087]]),
    one('frame',.150,[[-1.13,.085],[-.77,.06],[-.53,-.04],[-.60,-.22],[-.77,-.60],[-.96,-.64],[-1.07,-.52],[-1.01,-.31]]),
    one('frame',.132,[[.39,.23],[.81,.30],[1.64,.358],[1.91,.39],[2.20,.34],[2.20,.27],[1.83,.245],[1.62,.259],[.72,.202],[.41,.138]]),
    one('inset',.090,[[-1.10,.319],[-.93,.321],[-.73,.514],[-.94,.535],[-1.08,.429]]),
    one('inset',.087,[[.10,.31],[.29,.31],[.50,.55],[.31,.56],[.19,.46]]),
    one('edge',.148,[[-1.18,.537],[-.98,.653],[-.72,.63],[-.53,.574],[.19,.565],[.45,.625],[.67,.608],[.78,.51],[.65,.454],[.40,.454],[.21,.483],[-.65,.472],[-.95,.449],[-1.16,.48]]),
    ...faces('frame',.226,[[-1.21,.174],[-.98,.254],[-.23,.249],[.06,.224],[.024,.166],[-.49,.135],[-1.03,.124]]),
    ...faces('signal',.250,[[-.92,.174],[-.78,.216],[-.41,.212],[-.32,.186],[-.42,.166],[-.84,.154]]),
    ...faces('inset',.155,[[-.94,.516],[-.75,.563],[-.55,.532],[-.61,.497],[-.90,.477]]),
  ],
};

type Lens=readonly [number,number,number,number,number];
const emitters:Record<Tagger,Lens>={
  sidearm:[1.12,.16,.070,.133,8], compact:[1.44,.17,.056,.136,4],
  carbine:[2.12,.25,.053,.104,6], bullpup:[1.64,.25,.061,.142,6], scout:[2.20,.31,.053,.091,6],
};
const lensOffset=.009;
export function relayEmitterPoint(id:Tagger){
  const [x,y]=emitters[id];return point(x+lensOffset,y,0);
}
function lens([x,y,h,w,sides]:Lens,ink:Finish):MeshFace[]{
  const polygon=(shift:number,r:number)=>Array.from({length:sides},(_,i)=>{
    const a=(i+.5)*Math.PI*2/sides;
    return point(x+shift,y+Math.cos(a)*h*r,Math.sin(a)*w*r);
  });
  const a=polygon(.0005,1.22),b=polygon(.004,.89);
  const rim=a.map((p,i)=>{
    const j=(i+1)%sides;
    return {points:[p,a[j]!,b[j]!,b[i]!],color:palettes.frame[i%2?2:3]};
  });
  return [...rim,{points:b,color:ink[3]},{points:polygon(lensOffset,.62),color:ink[2]}];
}
const cache=new Map<string,readonly MeshFace[]>();
export function weaponMesh(id:Tagger,frost=false):readonly MeshFace[]{
  const key=id+':'+frost;
  const stored=cache.get(key);if(stored)return stored;
  const signal=frost?palettes.blue:palettes.amber;
  const result=body[id].flatMap(([skin,z,depth,outline])=>shell(outline,z,depth,skin==='signal'?signal:palettes[skin]));
  result.push(...lens(emitters[id],signal));
  cache.set(key,result);return result;
}
