export type Vec = { x: number; y: number; z: number };
export type Face = { points: Vec[]; color: string; normal?: Vec; details?: Face[]; mark?: string };
export const taggerName = {
  carbine:'Cinder relay', sidearm:'Flint puck', compact:'Drift loop',
  bullpup:'Arc cradle', scout:'Beacon prism',
} as const;
export type Tagger = keyof typeof taggerName;

const point=(x:number,y:number,z:number):Vec=>({x,y,z});
const teams={
  ember:{base:'#634b43',bright:'#a77056',visor:'#ffe2a0'},
  frost:{base:'#405566',bright:'#688da5',visor:'#c9f9ff'},
};
// A ceramic faceplate follows the head rather than sitting like goggles.
// Front-facing surfaces keep its small paired sensors readable at both LODs.
function faceplate(position:(x:number,y:number,z:number)=>Vec, normal:Vec, frost:boolean):Face[] {
  const shape=(color:string,z:number,outline:readonly (readonly [number,number])[]):Face=>({
    color,normal,points:outline.map(([x,y])=>position(x,y,z)),
  });
  const result=[
    shape(frost?'#657884':'#6d7172',.185,[[-.128,1.538],[.128,1.538],[.110,1.467],[.044,1.467],[0,1.480],[-.044,1.467],[-.110,1.467]]),
    shape(frost?'#8a9ba3':'#89908d',.187,[[-.084,1.531],[.084,1.531],[.047,1.507],[0,1.484],[-.047,1.507]]),
  ];
  for(const sign of [-1,1]){
    const recess=[ [.038,1.509],[.060,1.517],[.096,1.515],[.109,1.508],[.088,1.499],[.059,1.499] ] as const;
    result.push(shape('#262e33',.190,recess.map(([x,y])=>[x*sign,y])));
    result.push(shape('#43505a',.192,[[.048*sign,1.508],[.071*sign,1.514],[.098*sign,1.509],[.078*sign,1.502]]));
    result.push(shape(frost?'#accdd9':'#e0b984',.194,[[.068*sign,1.514],[.081*sign,1.514],[.083*sign,1.503],[.068*sign,1.503]]));
  }
  return result;
}

export function operative(x:number, ground:number, z:number, yaw:number, frost:boolean, gait:number):Face[] {
  const palette=teams[frost?'frost':'ember'], c=Math.cos(yaw),s=Math.sin(yaw);
  const position=(a:number,b:number,d:number)=>point(x+a*c+d*s,ground+b,z+d*c-a*s);
  const direction=(a:number,b:number,d:number)=>point(a*c+d*s,b,d*c-a*s);
  const mesh:Face[]=[];
  function part(cx:number,base:number,cz:number,width:number,height:number,depth:number,lit:string,dark:string,bevel=0,leanX=0,leanZ=0) {
    const a=width/2,d=depth/2;
    const ring=(y:number,inset:number,dx=0,dz=0)=>[
      position(cx+dx-a+inset,y,cz+dz-d+inset),position(cx+dx+a-inset,y,cz+dz-d+inset),
      position(cx+dx+a-inset,y,cz+dz+d-inset),position(cx+dx-a+inset,y,cz+dz+d-inset),
    ];
    const bottom=ring(base,0),top=ring(base+height,bevel,leanX,leanZ);
    const normals=[direction(0,0,-1),direction(1,0,0),direction(0,0,1),direction(-1,0,0)];
    for(let i=0;i<4;i++){
      const n=(i+1)%4;mesh.push({points:[bottom[i]!,bottom[n]!,top[n]!,top[i]!],color:i%2?dark:lit,
        ...(bevel || leanX || leanZ ? {} : {normal:normals[i]})});
    }
    mesh.push({points:top,color:lit,normal:direction(0,1,0)});
  }
  for(const side of [-1,1]){
    const stride=side*gait*.15,lift=Math.max(0,side*gait)*.047;
    const knee=.045+stride*.52;
    part(side*.135,lift+.10,stride,.177,.318-lift,.205,'#42464a','#272b30',.018,0,knee-stride);
    part(side*.135,.397,knee,.194,.30,.23,'#454a4e','#2d3135',.022,0,-knee);
    part(side*.135,lift,stride+.055,.228,.151,.33,'#3f454a','#272b30',.028);
    part(side*.135,.397,knee+.107,.153,.119,.065,'#57595a','#444749',.02);
    part(side*.318,.947,-.025-stride*.17,.157,.252,.18,'#41474c','#2d3237',.023,-side*.035,.039+stride*.17);
    part(side*.318,.815,.140-stride*.14,.143,.175,.203,'#42484e','#292f34',.022,0,-.156);

  }
  part(0,.63,0,.457,.17,.305,'#3e4144','#282c2f',.024);
  part(0,.765,0,.467,.078,.34,'#65594d','#44403b',.015);
  part(0,.84,0,.511,.4,.329,'#474b50','#2c3136',.018);
  part(0,.877,.167,.339,.303,.087,palette.base,'#383a3b',.025);
  part(0,1.231,0,.146,.114,.166,'#353737','#282c2e',.029);
  part(0,1.301,.012,.285,.221,.313,'#303437','#272a2c',.033);
  part(0,1.533,-.018,frost ? .337 : .357,.175,.332,'#4b4d4b','#313533',.05);
  part(0,1.443,.137,.24,.055,.092,'#323431','#292d2b',.017);
  mesh.push(...faceplate(position,direction(0,0,1),frost));
  if(frost)part(-.154,1.522,-.028,.051,.080,.13,palette.base,'#303945',.01);
  part(.24,.88,.36,.19,.16,.50,'#8997a8','#222b36',.018);
  part(.24,.91,.60,.155,.05,.024,palette.visor,palette.bright);
  return mesh;
}

// Rendering-only shell. The coarse version and the detailed version use the
// same height, aim point and team markings; neither changes the server hitbox.
export function detailedOperative(x:number, ground:number, z:number, yaw:number, frost:boolean, gait:number):Face[] {
  const palette=teams[frost?'frost':'ember'], c=Math.cos(yaw),s=Math.sin(yaw);
  const position=(a:number,b:number,d:number)=>point(x+a*c+d*s,ground+b,z+d*c-a*s);
  const rotate=(a:number,b:number,d:number)=>point(a*c+d*s,b,d*c-a*s);
  const mesh:Face[]=[];
  const shell='#535c63', mid='#414950', shadow='#262d33', joint='#30373d';
  function plate(cx:number,y:number,cz:number,width:number,h:number,depth:number,lit:string,dark:string,cap=.04,taper=0,leanX=0,leanZ=0){
    const a=width/2,b=depth/2,u=Math.min(cap,a*.46,b*.46);
    const outline=[[-a+u,-b],[a-u,-b],[a,-b+u],[a,b-u],[a-u,b],[-a+u,b],[-a,b-u],[-a,-b+u]] as const;
    const ring=(y0:number,scale:number,dx=0,dz=0)=>outline.map(([px,pz])=>position(cx+dx+px*scale,y0,cz+dz+pz*scale));
    const base=ring(y,1), top=ring(y+h,1-taper,leanX,leanZ);
    for(let i=0;i<8;i++){
      const n=(i+1)%8,[sa,sd]=outline[i]!,[ea,ed]=outline[n]!;
      const ax=ed-sd,az=sa-ea,ay=(taper*(ax*sa+az*sd)-ax*leanX-az*leanZ)/h;
      mesh.push({points:[base[i]!,base[n]!,top[n]!,top[i]!],color:i===0||i===1||i>=5?lit:dark,normal:rotate(ax,ay,az)});
    }
    mesh.push({points:top,color:lit,normal:rotate(0,1,0)});
  }
  for(const side of [-1,1]){
    const stride=side*gait*.155,lift=Math.max(0,side*gait)*.060;
    const leg=side*.135,knee=.046+stride*.52;
    plate(leg,lift,stride+.053,.216,.129,.345,mid,shadow,.037,.13);
    plate(leg,lift+.103,stride,.173,.317-lift,.205,mid,shadow,.032,.14,0,knee-stride);
    plate(leg,.396,knee,.183,.124,.198,joint,shadow,.031,.09);
    plate(leg,.406,knee+.101,.145,.116,.071,shell,joint,.021,.12,0,-.019);
    plate(leg,.475,knee,.204,.31,.229,mid,shadow,.047,.09,0,-knee);
    const elbowZ=-.023-stride*.2, handZ=.226-stride*.15;
    plate(side*.321,.926,elbowZ,.157,.27,.189,mid,shadow,.036,.12,-side*.044,.021-elbowZ);
    plate(side*.277,1.091,.021,.173,.147,.219,palette.base,shadow,.052,.17);
    plate(side*.323,.906,elbowZ,.14,.114,.171,joint,shadow,.039,.14);
    plate(side*.298,.802,handZ*.74,.139,.151,.20,mid,shadow,.032,.16,side*.025,elbowZ-handZ*.74+.068);
    plate(side*.257,.816,handZ+.071,.123,.093,.149,joint,shadow,.031,.08,side*.02,-.04);
    plate(side*.145,.811,.211,.112,.129,.084,palette.base,shadow,.019,.1);
    plate(side*.122,1.072,.166,.064,.148,.049,palette.bright,palette.base,.011,.09);
  }
  plate(0,.655,0,.44,.155,.308,mid,shadow,.046,.09);
  plate(0,.782,.006,.462,.056,.344,'#655a4e','#403b35',.025,.06);
  plate(0,.787,.193,.084,.043,.037,shell,joint,.008);
  plate(0,.837,.008,.489,.397,.328,mid,shadow,.064,.12);
  plate(0,.866,.156,.333,.295,.106,palette.base,shadow,.034,.15);
  plate(0,.908,.217,.236,.127,.039,mid,joint,.014,.1);
  plate(0,1.052,-.166,.275,.14,.08,palette.base,joint,.028,.13);
  plate(0,1.221,.011,.147,.122,.16,joint,shadow,.040,.075);
  plate(0,1.302,.013,.284,.211,.311,'#343837','#272b29',.065,.025);
  plate(0,1.523,-.02,frost ? .339 : .363,.185,.347,'#4a4e4b',mid,.090,.21);
  plate(0,1.534,.011,.329,.046,.314,'#3b3e39','#303331',.067,.06);
  plate(0,1.37,.157,.181,.113,.055,'#363a37','#30332f',.034,.11);
  mesh.push(...faceplate(position,rotate(0,0,1),frost));
  if(frost)plate(-.160,1.493,-.033,.055,.108,.122,palette.base,shadow,.016);
  else {
    plate(-.158,1.495,-.056,.054,.107,.120,palette.base,shadow,.016);
    plate(.159,1.526,-.071,.041,.046,.084,palette.bright,shadow,.012);
  }
  plate(.207,.89,.394,.153,.136,.395,mid,shadow,.028);
  plate(.207,.922,.586,.117,.044,.023,palette.visor,palette.bright,.009);
  return mesh;
}

type Poly = { tint:string; points:readonly number[] };
const poly=(tint:string,...points:number[]):Poly=>({tint,points});

// Fictional sport equipment: each rig is built around a floating relay core,
// with a different enclosure. The cosmetics never affect game rules.
const rigs={
  carbine:{ reach:144, top:48, bottom:86, opening:24, style:'bridge' },
  sidearm:{ reach:101, top:42, bottom:91, opening:29, style:'disc' },
  compact:{ reach:121, top:51, bottom:86, opening:26, style:'loop' },
  bullpup:{ reach:126, top:36, bottom:93, opening:37, style:'cradle' },
  scout:{ reach:160, top:44, bottom:74, opening:20, style:'prism' },
} as const;
export type TaggerMotion = {
  timeMs: number;
  move?: number;
  strafe?: number;
  turn?: number;
  reducedMotion?: boolean;
};

function bounded(value: number | undefined, min: number, max: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : 0;
}

// Pixel offsets are defined in the same 300px reference space as the rig art.
// No viewport transforms, camera motion, game-state mutation or timing change.
export function taggerSway(motion?: TaggerMotion): { x: number; y: number; roll: number } {
  if (!motion || motion.reducedMotion) return { x: 0, y: 0, roll: 0 };
  const time = bounded(motion.timeMs, 0, Number.MAX_SAFE_INTEGER);
  const move = bounded(motion.move, 0, 1);
  const strafe = bounded(motion.strafe, -1, 1);
  const turn = bounded(motion.turn, -1, 1);
  const cycle = (time % 720) * Math.PI / 360;
  const idle = (time % 3300) * Math.PI / 1650;
  return {
    x: Math.sin(cycle) * 2.4 * move - strafe * 2.5 - turn * 2,
    y: Math.sin(idle) * .55 + (1 - Math.cos(cycle * 2)) * 1.65 * move,
    roll: Math.sin(cycle) * .013 * move - strafe * .015 - turn * .019,
  };
}

export function drawTagger(ctx:CanvasRenderingContext2D,width:number,height:number,model:Tagger,pulse:number,frost:boolean,motion?:TaggerMotion) {
  const scale=height/300, kick=motion?.reducedMotion?0:bounded((pulse-.05)*7,0,1);
  const sway=taggerSway(motion), c=Math.cos(sway.roll), s=Math.sin(sway.roll);
  const ax=width*.94+(sway.x+kick*4)*scale,ay=height-124*scale+(sway.y+kick*5)*scale;
  const team=frost?'#8cc8d8':'#e9ad75', rim=frost?'#4c6875':'#785a48';
  const draw=({tint,points}:Poly)=>{
    ctx.beginPath();
    for(let i=0;i<points.length;i+=2){
      // Rotate around a palm near the screen edge, so the two hands
      // and the rig stay joined during motion.
      const lx=56-points[i]!,ly=points[i+1]!-103;
      const x=ax+(lx*c-ly*s-56)*scale,y=ay+(lx*s+ly*c+103)*scale;
      if(i)ctx.lineTo(x,y);else ctx.moveTo(x,y);
    }
    ctx.closePath();ctx.fillStyle=tint;ctx.fill();
  };
  const paint=(tint:string,...points:number[])=>draw(poly(tint,...points));
  const {reach:r,top:t,bottom:b,opening:o,style}=rigs[model];
  const m=(t+b)/2, far=r-9, near=r-o-23;
  // Forearms are drawn behind the shell; knuckles overlay the front edge.
  paint('#29323b',4,125,24,106,49,94,68,95,83,108,95,125);
  paint('#47555d',15,125,39,106,57,100,75,108,81,125);
  paint(rim,24,121,43,107,48,107,42,122);
  paint('#273039',82,125,100,109,107,91,116,88,123,101,110,125);
  paint('#536269',89,125,106,107,113,99,120,101,109,125);
  paint('#252e38',43,b+8,49,m-5,69,t-3,near,t-6,far,t+3,r,m,far,b-1,near,b+5,73,b+12);
  paint(rim,48,m-3,70,t,near,t-3,far,t+4,r,m,far,m+2,near,t+6,76,t+10,60,m+4);
  paint('#4f6169',57,b+1,75,b+7,near,b,far,b-7,r,m,far,m+7,near,b+4,74,b+12,57,b+9);
  paint('#121b23',near,m-6,near+7,t+9,far-5,t+10,far,m,far-4,b-8,near+7,b-4);
  paint(team,near+6,m-2,near+12,t+13,far-11,t+14,far-5,m,far-12,b-13,near+12,b-10);
  if(style==='bridge')paint('#637981',64,t-2,75,t-14,104,t-17,113,t-8,83,t-8,75,t-2);
  if(style==='disc')paint('#78848b',58,m-5,65,t+5,79,t+3,88,m,81,b-8,64,b-9);
  if(style==='loop')paint(rim,73,t-3,80,t-14,102,t-15,110,t-9,107,t-5,98,t-10,85,t-8,82,t-3);
  if(style==='cradle')paint('#5d7076',48,m,51,t+2,64,t-7,71,t-7,63,t+5,60,m+4);
  if(style==='prism')paint('#90a1a0',83,t-5,123,t-12,131,t-8,107,t-2,85,t+1);
  paint('#2b353d',47,100,55,88,61,83,70,83,74,89,68,94,63,103,54,108);
  paint('#60727a',53,94,60,85,67,86,67,91,59,97);
  paint('#36454d',94,106,96,98,105,87,112,86,116,91,110,96,104,104,101,110);
  paint('#71858b',99,98,105,90,111,90,110,94,104,101);
  if(pulse>.13 && !motion?.reducedMotion){
    // A compact ribbon leaves the lattice, not a realistic muzzle flash.
    paint(team,r+1,m,r+8,m-6,r+16,m-4,r+12,m,r+16,m+4,r+8,m+6);
  }
}
