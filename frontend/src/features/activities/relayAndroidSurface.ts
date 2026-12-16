import type { SceneFace as Face, ScenePoint as P } from './clientSceneTypes';
import { relayArmSwing, type RelayPose } from './relayLocomotion';

type Transform = (x:number,y:number,z:number)=>P;
type Shell = readonly [y:number,x:number,z:number,halfWidth:number,halfDepth:number];
const paint={
  frost:{shell:'#657d90',edge:'#4f6879',dark:'#314250',soft:'#3d505c',accent:'#a6e2eb'},
  ember:{shell:'#706c66',edge:'#584d42',dark:'#383439',soft:'#474349',accent:'#f7b685'},
};
const sin=Math.sin,cos=Math.cos,pi=Math.PI;
const profile=(t:number,power:number)=>Math.sign(t)*Math.pow(Math.abs(t),power);
const profiles=new Map<string,readonly (readonly [number,number])[]>();
function outline(sides:number,power:number){
  const key=sides+':'+power;
  const known=profiles.get(key);
  if(known)return known;
  const value=Array.from({length:sides},(_,j)=>{
    const a=2*pi*j/sides;
    return [profile(sin(a),power),profile(cos(a),power)] as const;
  });
  profiles.set(key,value);
  return value;
}

export function relayAndroidSurface(pose:RelayPose,frost:boolean,project:Transform,coarse=false):Face[]{
  const faces:Face[]=[];
  const m=paint[frost?'frost':'ember'];
  function loft(rings:readonly Shell[],sides:number,tones:readonly string[],power=.87){
    if(coarse){
      sides=Math.max(4,Math.floor(sides/4));
      const last=rings.length-1,interval=Math.max(2,Math.ceil(last/4));
      rings=rings.filter((_,i)=>i===last||i%interval===0);
    }
    const crossSection=outline(sides,power);
    const vertices=rings.map(([y,x,z,rx,rz])=>crossSection.map(([dx,dz])=>project(x+rx*dx,y,z+rz*dz)));
    for(let i=1;i<vertices.length;i++)for(let j=0;j<sides;j++){
      const n=(j+1)%sides,a=vertices[i-1]![j]!,b=vertices[i-1]![n]!,c=vertices[i]![n]!,d=vertices[i]![j]!;
      const ux=b.x-a.x,uy=b.y-a.y,uz=b.z-a.z,vx=c.x-a.x,vy=c.y-a.y,vz=c.z-a.z;
      const normal={x:uy*vz-uz*vy,y:uz*vx-ux*vz,z:ux*vy-uy*vx};
      const l=Math.hypot(normal.x,normal.y,normal.z)||1;
      normal.x/=l;normal.y/=l;normal.z/=l;
      faces.push({points:[a,b,c,d],color:tones[Math.floor(j*tones.length/sides)]!,normal});
    }
    faces.push({points:[...vertices[0]!].reverse(),color:tones[0]!},
      {points:vertices.at(-1)!,color:tones[0]!});
  }
  const main=[m.soft,m.dark,m.edge,m.soft,m.dark,m.soft,m.edge,m.soft];
  const trim=[m.soft,m.dark,m.dark,m.soft,m.edge,m.soft,m.dark,m.dark];
  // Continuous torso envelope: pelvis, taper at the waist, rib cage, clavicles
  // and a close collar opening. Longitudinal rings indicate different anatomy,
  // not simple equal subdivision of primitive walls.
  loft([
    [.702,0,-.015,.104,.082],[.725,0,-.011,.168,.132],[.756,0,-.008,.183,.143],
    [.802,0,-.008,.170,.138],[.850,0,-.002,.145,.116],[.905,0,.002,.146,.114],
    [.960,0,.003,.164,.130],[1.020,0,.006,.188,.150],[1.082,0,.010,.200,.156],
    [1.172,0,.012,.216,.151],[1.255,0,.005,.242,.127],[1.315,0,-.002,.231,.102],
    [1.340,0,-.005,.183,.100],[1.354,0,-.008,.109,.083],
    [1.366,0,-.006,.072,.062],[1.389,0,.001,.057,.051],
  ],24,main,.72);
  loft([[1.350,0,0,.067,.060],[1.383,0,0,.059,.053],[1.418,0,.004,.052,.049],
    [1.454,0,.009,.046,.042],[1.482,0,.012,.047,.044]],16,trim);
  // Nested low-profile pectoral armour and a curved spine protector, with a seam
  // between the plates that follows, rather than replaces, the rib cage.
  for(const side of [-1,1]){
    if(!coarse)loft([[1.012,side*.084,.144,.045,.010],[1.047,side*.094,.153,.083,.018],
      [1.087,side*.101,.156,.095,.023],[1.136,side*.104,.148,.105,.032],
      [1.180,side*.102,.137,.099,.030],[1.213,side*.095,.121,.078,.023],
      [1.232,side*.090,.101,.040,.011]],16,[m.shell,m.edge,m.dark,m.edge],.66);
    loft([[1.072,side*.139,.159,.010,.011],[1.120,side*.142,.177,.015,.013],
      [1.156,side*.143,.174,.011,.012],[1.177,side*.141,.166,.006,.007]],8,[m.accent,m.edge,m.edge,m.accent]);
  }
  for(const side of [-1,1]){
    const f=side<0?pose.left:pose.right;
    const kneeX=side*.128+f.x*.42,kneeZ=.053+f.z*.54;
    const hipX=side*.116,ankleX=side*.124+f.x;
    const arm=relayArmSwing(pose,side);
    // One silhouette from ankle to pelvis, with narrowed hinge clearances and
    // inflated calf/quadriceps regions. Rings near the change of direction
    // keep the knee visually joined as the foot lifts.
    loft([
      [f.lift+.065,ankleX,f.z,.046,.047],[f.lift+.107,ankleX,f.z,.051,.056],
      [f.lift+.147,ankleX*.92+kneeX*.08,f.z*.92+kneeZ*.08,.059,.069],
      [f.lift*.78+.200,ankleX*.78+kneeX*.22,f.z*.78+kneeZ*.22,.068,.078],
      [f.lift*.51+.262,ankleX*.51+kneeX*.49,f.z*.51+kneeZ*.49,.074,.080],
      [f.lift*.26+.329,ankleX*.26+kneeX*.74,f.z*.26+kneeZ*.74,.072,.076],
      [.389,kneeX,kneeZ,.065,.066],[.435,kneeX,kneeZ,.061,.064],
      [.462,kneeX,kneeZ,.070,.080],[.494,kneeX,kneeZ,.073,.086],
      [.539,kneeX*.79+hipX*.21,kneeZ*.82,.083,.091],
      [.598,kneeX*.61+hipX*.39,kneeZ*.63,.092,.098],
      [.661,kneeX*.35+hipX*.65,kneeZ*.45,.097,.105],
      [.727,hipX,kneeZ*.24,.091,.100],[.779,hipX,.005,.075,.091],
      [.817,hipX,0,.055,.067],
    ],20,[m.shell,m.edge,m.edge,m.dark,m.soft,m.dark,m.edge,m.shell]);
    loft([[f.lift,ankleX,f.z+.040,.066,.136],[f.lift+.018,ankleX,f.z+.046,.080,.144],
      [f.lift+.054,ankleX,f.z+.040,.079,.139],[f.lift+.091,ankleX,f.z+.018,.062,.105],
      [f.lift+.127,ankleX,f.z-.010,.043,.055]],16,[m.edge,m.edge,m.dark,m.edge],.68);
    if(!coarse)loft([[.440,kneeX,kneeZ+.066,.029,.015],[.464,kneeX,kneeZ+.079,.052,.025],
      [.497,kneeX,kneeZ+.080,.056,.028],[.518,kneeX,kneeZ+.073,.033,.016]],12,[m.edge,m.shell,m.shell,m.soft]);
    // The upper-arm mass nests into the clavicle. Wrist and elbow narrow
    // organically, with curved mechanical plating rather than box cuffs.
    loft([
      [.774,side*.264,arm.hand+.045,.041,.046],[.809,side*.267,arm.hand+.030,.043,.048],
      [.841,side*.278,arm.hand,.044,.052],[.876,side*.292,arm.hand*.62+arm.elbow*.38,.052,.062],
      [.915,side*.307,arm.hand*.28+arm.elbow*.72,.062,.069],[.955,side*.313,arm.elbow,.051,.058],
      [.994,side*.305,arm.elbow*.84,.054,.064],[1.030,side*.296,arm.elbow*.65,.063,.071],
      [1.100,side*.292,arm.elbow*.46,.073,.075],[1.151,side*.279,.009+arm.elbow*.28,.077,.081],
      [1.202,side*.267,.010,.083,.082],[1.254,side*.252,.008,.088,.087],
      [1.299,side*.228,.007,.079,.084],[1.328,side*.214,.006,.062,.072],
      [1.352,side*.195,.004,.049,.051],
    ],18,[m.shell,m.edge,m.edge,m.dark,m.soft,m.dark,m.edge,m.shell]);
    loft([[.752,side*.257,arm.hand+.070,.026,.037],[.772,side*.263,arm.hand+.068,.043,.054],
      [.799,side*.263,arm.hand+.060,.047,.052],[.822,side*.264,arm.hand+.048,.044,.043],
      [.841,side*.267,arm.hand+.027,.033,.030]],12,[m.shell,m.edge,m.dark,m.edge],.80);
  }
  return faces;
}
