// A render-only system catalogue. Campaign rules still decide what is surveyed
// and selectable; these bodies and their presentation distances never affect orders.
type Rgb=readonly [number,number,number];
type Point=Readonly<{x:number;y:number;z:number}>;
export type AndromedaBodyKind='star'|'rocky'|'terrestrial'|'gas-giant'|'ice-giant'|'moon';
export type AndromedaBody=Readonly<{
  id:string;
  name:string;
  kind:AndromedaBodyKind;
  at:Point;
  radius:number;
  color:Rgb;
  tilt:number;
  orbitRadius?:number;
  orbitInclination?:number;
  orbitCenter?:Point;
  ring?:Readonly<{inner:number;outer:number;color:Rgb}>;
}>;
export type AndromedaAsteroidBelt=Readonly<{inner:number;outer:number;count:number;seed:number}>;
export type AndromedaStellarScene=Readonly<{
  bodies:readonly AndromedaBody[];
  belts:readonly AndromedaAsteroidBelt[];
  extent:number;
}>;

const center=Object.freeze({x:0,y:0,z:0});
const stars=[
  {name:'Amber dwarf',color:[1,.62,.31],radius:1.75},
  {name:'Golden primary',color:[1,.78,.49],radius:2.15},
  {name:'White primary',color:[.79,.88,1],radius:2.45},
  {name:'Blue primary',color:[.58,.73,1],radius:2.6},
] as const;
const palettes={
  rocky:[[.64,.42,.29],[.51,.49,.45],[.7,.32,.24]],
  terrestrial:[[.18,.52,.67],[.32,.60,.48],[.54,.48,.29],[.32,.55,.72]],
  'gas-giant':[[.81,.57,.37],[.61,.55,.71],[.78,.71,.53]],
  'ice-giant':[[.32,.66,.82],[.28,.49,.75],[.56,.69,.79]],
  moon:[[.51,.52,.55],[.59,.48,.41],[.58,.62,.67]],
} satisfies Record<Exclude<AndromedaBodyKind,'star'>,readonly Rgb[]>;
const numerals=['I','II','III','IV','V','VI','VII'] as const;
const moonLetters=['a','b','c'] as const;
const fixed=(n:number)=>Math.round(n*1e5)/1e5;
const range=(t:number,a:number,b:number)=>a+t*(b-a);
const pick=<T>(values:readonly T[],t:number)=>values[Math.floor(t*values.length)]!;

function visualSeed(id:number, key:string){
  let h=0x811c9dc5;
  for(const c of 'andromeda:stellar:1:'+id+':'+key.slice(0,128)){
    h=Math.imul(h^c.charCodeAt(0),0x01000193);
  }
  return h>>>0;
}
function sequence(seed:number){
  let state=seed;
  return ()=>{
    state=(state+0x6d2b79f5)|0;
    let n=Math.imul(state^(state>>>15),state|1);
    n^=n+Math.imul(n^(n>>>7),n|61);
    return ((n^(n>>>14))>>>0)/4294967296;
  };
}
function orbit(c:Point,r:number,bearing:number,inclination:number):Point{
  const side=Math.sin(bearing)*r;
  return {
    x:fixed(c.x+Math.cos(bearing)*r),
    y:fixed(c.y+side*Math.sin(inclination)),
    z:fixed(c.z+side*Math.cos(inclination)),
  };
}

export function createAndromedaStellarScene(systemId:number,key=''):AndromedaStellarScene{
  if(!Number.isSafeInteger(systemId)||systemId<0)throw new RangeError('Expected a non-negative stellar system id.');
  const seed=visualSeed(systemId,key),random=sequence(seed);
  const primary=pick(stars,random());
  const bodies:AndromedaBody[]=[{id:'primary',name:primary.name,kind:'star',at:center,
    radius:primary.radius,color:primary.color,tilt:0}];
  const count=4+Math.floor(random()*4);
  const beltAfter=2+Math.floor(random()*(count-3));
  const belts:AndromedaAsteroidBelt[]=[];
  let orbitRadius=range(random(),6.2,7.8),farEdge=0;
  for(let i=0;i<count;i++){
    const kind=i===0?'rocky':i===1?'terrestrial':i===count-1?'ice-giant':
      i===count-2||random()>.59?'gas-giant':'rocky';
    const radius=fixed(kind==='gas-giant'?range(random(),1.72,2.38):kind==='ice-giant'?
      range(random(),1.22,1.66):kind==='terrestrial'?range(random(),.81,1.04):range(random(),.47,.73));
    const bearing=random()*2*Math.PI,inclination=range(random(),-.075,.075);
    const at=orbit(center,orbitRadius,bearing,inclination);
    const id='planet-'+(i+1),name=numerals[i]!;
    const ring=kind==='gas-giant'&&(i===count-2||random()>.61)?
      {inner:fixed(radius*1.35),outer:fixed(radius*2.08),color:[.55,.47,.36] as const}:undefined;
    bodies.push({id,name,kind,at,radius,color:pick<Rgb>(palettes[kind],random()),tilt:fixed(range(random(),-.38,.38)),
      orbitRadius:fixed(orbitRadius),orbitInclination:inclination,orbitCenter:center, ...(ring?{ring}:{})});
    const moonCount=kind==='gas-giant'?1+Math.floor(random()*2):kind==='ice-giant'||(kind==='terrestrial'&&random()>.24)?1:0;
    let outer=ring?.outer??radius;
    for(let n=0;n<moonCount;n++){
      const radiusOfMoon=fixed(range(random(),.15,.34));
      const distance=fixed((ring?.outer??radius)+.8+n*.9);
      const moonBearing=random()*2*Math.PI,moonInclination=range(random(),-.26,.26);
      bodies.push({id:id+'-moon-'+(n+1),name:name+'-'+moonLetters[n],kind:'moon',
        at:orbit(at,distance,moonBearing,moonInclination),
        radius:radiusOfMoon,color:pick<Rgb>(palettes.moon,random()),tilt:0,orbitRadius:distance,
        orbitInclination:moonInclination,orbitCenter:at});
      outer=distance+radiusOfMoon;
    }
    farEdge=orbitRadius+outer;
    orbitRadius=farEdge+range(random(),3.4,4.7);
    if(i===beltAfter){
      const inner=farEdge+1.15,outer=inner+1.48;
      belts.push({inner:fixed(inner),outer:fixed(outer),count:96,seed:(seed^0xad152ba6)>>>0});
      orbitRadius=outer+4.4;
    }
    // Leave room for the incoming planet's possible rings and moons, not just
    // for the previous path. Scene units are illustrative, not kilometres.
    if(i>=count-4)orbitRadius+=5;
  }
  return {bodies,belts,extent:Math.ceil(farEdge+4)};
}

export const MINING_STATION_VISUAL_ID = 'orbital-mining';
export function miningStationPosition(belt: AndromedaAsteroidBelt) {
  // Above the belt plane so the structure doesn't intersect the asteroid meshes.
  const orbit = (belt.inner + belt.outer) / 2;
  const angle = (belt.seed / 2 ** 32) * Math.PI * 2;
  return {x:Math.cos(angle)*orbit, y:2.55, z:Math.sin(angle)*orbit};
}
