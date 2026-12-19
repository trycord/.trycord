import type { SceneFace as Face, ScenePoint as P } from './clientSceneTypes';
import { relayArmSwing, type RelayPose } from './relayLocomotion';
import { relayLoopNormals } from './relaySmoothSurface';

type Transform = (x:number,y:number,z:number)=>P;
type Shell = readonly [y:number,x:number,z:number,halfWidth:number,halfDepth:number];
const paint={
  frost:{shell:'#598c98',edge:'#627f8b',dark:'#202d35',soft:'#364951',accent:'#abe8e9',pipe:'#6ea5b0',pack:'#415d67'},
  ember:{shell:'#a55337',edge:'#753d30',dark:'#25282c',soft:'#373a3d',accent:'#f4b280',pipe:'#b84d38',pack:'#4b4542'},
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

export function relayAndroidSurface(pose:RelayPose,frost:boolean,project:Transform,coarse=false,heldPitch?:number):Face[]{
  const faces:Face[]=[];
  const m=paint[frost?'frost':'ember'];
  function loft(rings:readonly Shell[],sides:number,tones:readonly string[],power=.87,soft=false){
    if(coarse){
      sides=Math.max(4,Math.floor(sides/4));
      const last=rings.length-1,interval=Math.max(2,Math.ceil(last/4));
      rings=rings.filter((_,i)=>i===last||i%interval===0);
    }
    const crossSection=outline(sides,power);
    const vertices=rings.map(([y,x,z,rx,rz])=>crossSection.map(([dx,dz])=>project(x+rx*dx,y,z+rz*dz)));
    const smooth=soft&&!coarse?relayLoopNormals(vertices):null;
    for(let i=1;i<vertices.length;i++)for(let j=0;j<sides;j++){
      const n=(j+1)%sides,a=vertices[i-1]![j]!,b=vertices[i-1]![n]!,c=vertices[i]![n]!,d=vertices[i]![j]!;
      const ux=b.x-a.x,uy=b.y-a.y,uz=b.z-a.z,vx=c.x-a.x,vy=c.y-a.y,vz=c.z-a.z;
      const normal={x:uy*vz-uz*vy,y:uz*vx-ux*vz,z:ux*vy-uy*vx};
      const l=Math.hypot(normal.x,normal.y,normal.z)||1;
      normal.x/=l;normal.y/=l;normal.z/=l;
      faces.push({points:[a,b,c,d],color:soft?tones[0]!:tones[Math.floor(j*tones.length/sides)]!,normal,
        vertexNormals:smooth?[smooth[i-1]![j]!,smooth[i-1]![n]!,smooth[i]![n]!,smooth[i]![j]!]:undefined});
    }
    faces.push({points:[...vertices[0]!].reverse(),color:tones[0]!},
      {points:vertices.at(-1)!,color:tones[0]!});
  }
  // The detailed holding stance is swept along a bent arm rather than
  // stretching downward-oriented rings toward the grip. Coarse models keep
  // their existing distance-driven silhouette.
  function holdingArm(side:number,pitch:number){
    const rise=Math.max(-.24,Math.min(.24,pitch));
    const grip=side>0?[.22,1.116+rise*.33,.37] as const:[.105,1.178+rise*.51,.58] as const;
    const rings:readonly (readonly [number,number,number,number])[]=[
      [side*.213,1.31,.012,.075],[side*.311,1.24,.043,.083],
      [side*.336,1.125,.115,.073],[side*.322,1.01,.188,.053],
      [side*.26,1.017+rise*.22,side>0?.27:.36,.066],
      [grip[0]+side*.023,grip[1]-.027,grip[2]-.075,.037],
      [grip[0],grip[1],grip[2],.053],
      [grip[0]-.008,grip[1]+.016,grip[2]+.057,.042],
    ];
    const sides=10;
    const vertices=rings.map(([x,y,z,r],i)=>{
      const a=rings[Math.max(0,i-1)]!,b=rings[Math.min(rings.length-1,i+1)]!;
      const ax=b[0]-a[0],ay=b[1]-a[1],az=b[2]-a[2],l=Math.hypot(ax,ay,az);
      const tx=ax/l,ty=ay/l,tz=az/l,sideLen=Math.hypot(ty,tz);
      const uy=-tz/sideLen,uz=ty/sideLen;
      const vx=ty*uz-tz*uy,vy=-tx*uz,vz=tx*uy;
      return outline(sides,.77).map(([v,u])=>project(x+r*vx*v,y+r*(uy*u+vy*v),z+r*(uz*u+vz*v)));
    });
    const smooth=relayLoopNormals(vertices);
    for(let i=1;i<vertices.length;i++)for(let j=0;j<sides;j++){
      const n=(j+1)%sides,a=vertices[i-1]![j]!,b=vertices[i-1]![n]!,c=vertices[i]![n]!,d=vertices[i]![j]!;
      const ux=b.x-a.x,uy=b.y-a.y,uz=b.z-a.z,vx=c.x-a.x,vy=c.y-a.y,vz=c.z-a.z;
      const normal={x:uy*vz-uz*vy,y:uz*vx-ux*vz,z:ux*vy-uy*vx};
      const l=Math.hypot(normal.x,normal.y,normal.z)||1;
      faces.push({points:[a,b,c,d],color:i===3||i===6?m.dark:i===1||i===2?m.shell:m.soft,
        normal:{x:normal.x/l,y:normal.y/l,z:normal.z/l},vertexNormals:[smooth[i-1]![j]!,smooth[i-1]![n]!,smooth[i]![n]!,smooth[i]![j]!]});
    }
    faces.push({points:[...vertices[0]!].reverse(),color:m.dark},{points:vertices.at(-1)!,color:m.edge});
  }
  const main=[m.soft,m.dark,m.edge,m.soft,m.dark,m.soft,m.edge,m.soft];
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
  ],24,main,.82,true);
  // Shallow storm collar folds over the chest and back shell and rises
  // into a dark cowl. This closes the visual gap under the helmet.
  loft([[1.302,0,-.013,.141,.111],[1.340,0,-.010,.131,.104],
    [1.367,0,-.007,.115,.090],[1.397,0,.001,.098,.079],
    [1.431,0,.007,.082,.067],[1.461,0,.012,.066,.055]],16,[m.dark,m.dark,m.soft,m.dark,m.edge,m.soft,m.dark,m.soft],.88,true);
  // Rear module stays on the body across both quality tiers. It has a dark
  // central mass and visually separate team fins, rather than a glowing box.
  loft([[.972,0,-.139,.085,.037],[1.030,0,-.170,.118,.053],[1.195,0,-.173,.112,.059],
    [1.266,0,-.144,.075,.035]],8,[m.pack,m.dark,m.edge,m.pack],.58);
  // Nested low-profile pectoral armour and a curved spine protector, with a seam
  // between the plates that follows, rather than replaces, the rib cage.
  for(const side of [-1,1]){
    if(!coarse)loft([[1.012,side*.084,.144,.045,.010],[1.047,side*.094,.153,.083,.018],
      [1.087,side*.101,.156,.095,.023],[1.136,side*.104,.148,.105,.032],
      [1.180,side*.102,.137,.099,.030],[1.213,side*.095,.121,.078,.023],
      [1.232,side*.090,.101,.040,.011]],16,[m.shell,m.edge,m.dark,m.edge],.66);
    loft([[1.072,side*.139,.159,.010,.011],[1.120,side*.142,.177,.015,.013],
      [1.156,side*.143,.174,.011,.012],[1.177,side*.141,.166,.006,.007]],8,[m.accent,m.edge,m.edge,m.accent]);
    if(!coarse)loft([[.887,side*.074,.106,.033,.014],[.927,side*.078,.123,.066,.019],[.970,side*.085,.132,.068,.024],[1.010,side*.083,.138,.043,.012]],10,[m.dark,m.pack,m.edge,m.dark],.62);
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
    ],20,[m.soft,m.edge,m.soft,m.dark,m.soft,m.dark,m.edge,m.dark],.92,true);
    loft([[f.lift,ankleX,f.z+.040,.066,.136],[f.lift+.018,ankleX,f.z+.046,.080,.144],
      [f.lift+.054,ankleX,f.z+.040,.079,.139],[f.lift+.091,ankleX,f.z+.018,.062,.105],
      [f.lift+.127,ankleX,f.z-.010,.043,.055]],16,[m.edge,m.edge,m.dark,m.edge],.68);
    if(!coarse)loft([[.440,kneeX,kneeZ+.066,.029,.015],[.464,kneeX,kneeZ+.079,.052,.025],
      [.497,kneeX,kneeZ+.080,.056,.028],[.518,kneeX,kneeZ+.073,.033,.016]],12,[m.edge,m.shell,m.shell,m.soft]);
    if(!coarse)loft([
      [1.176,side*.267,.010,.060,.094],[1.216,side*.267,.010,.089,.098],
      [1.279,side*.243,.008,.090,.096],[1.322,side*.215,.006,.064,.071],
    ],12,[m.shell,m.pipe,m.dark,m.edge],.66);
    if(!coarse)loft([
      [f.lift*.78+.170,ankleX*.78+kneeX*.22,f.z*.78+kneeZ*.22+.050,.032,.018],
      [f.lift*.50+.241,ankleX*.50+kneeX*.50,f.z*.50+kneeZ*.50+.061,.050,.028],
      [f.lift*.30+.318,ankleX*.30+kneeX*.70,f.z*.30+kneeZ*.70+.064,.052,.025],
      [.390,kneeX,kneeZ+.053,.031,.018],
    ],10,[m.shell,m.edge,m.dark,m.soft],.70);
    if(!coarse&&heldPitch!==undefined){holdingArm(side,heldPitch);continue;}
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
