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

type Ink = 'shadow' | 'graphite' | 'steel' | 'ceramic' | 'bone' | 'rim' | 'marker' | 'core' | 'pin';
type Poly = { tint:Ink; points:readonly number[] };
const poly=(tint:Ink,...points:number[]):Poly=>({tint,points});

type Rig = { core: readonly [number, number]; contact:readonly [number,number]; sheets:readonly Poly[] };
// Five different enclosures around an impossible floating field crystal.
// These silhouette layers are prebuilt, so swapping a cosmetic adds no game
// state or geometry allocations to drawTagger's normal frame.
const rigs:Record<Tagger,Rig>={
  carbine:{ core:[137,56], contact:[87,79], sheets:[
    poly('shadow',35,91,49,46,74,28,143,24,163,39,156,48,143,39,114,42,104,75,151,73,164,63,171,69,154,88,103,92,77,105,47,105),
    poly('graphite',47,94,58,50,79,34,144,31,155,40,113,45,103,68,93,82,69,98),
    poly('ceramic',58,52,80,31,138,29,150,35,111,40,102,51,74,60),
    poly('steel',50,85,62,69,93,66,103,63,97,82,74,95,51,95),
    poly('bone',101,79,116,75,149,74,164,65,161,73,151,82,107,86),
    poly('rim',69,45,92,36,117,34,106,38,86,42,66,51),
    poly('marker',80,53,102,48,98,53,76,58),
    poly('shadow',119,79,139,78,134,83,115,84),
    poly('pin',67,77,73,75,74,80,68,82),
  ]},
  sidearm:{ core:[104,62], contact:[79,86], sheets:[
    poly('shadow',37,99,48,69,68,49,92,35,119,38,136,54,136,77,119,92,100,95,83,108,49,111),
    poly('ceramic',69,62,93,40,117,42,131,55,132,74,119,88,97,91,80,81),
    poly('bone',93,40,117,42,129,53,118,55,104,47,90,54,82,63,71,63),
    poly('graphite',57,74,72,61,83,66,82,78,97,92,81,101,49,103),
    poly('steel',49,93,67,76,77,76,78,86,88,93,70,100,51,101),
    poly('shadow',84,62,99,50,117,52,126,60,125,72,114,83,99,84,86,75),
    poly('rim',86,65,99,53,116,55,122,60,112,58,100,56,89,66),
    poly('marker',98,88,117,86,126,78,122,86,115,91,102,93),
    poly('pin',57,87,63,84,66,89,60,93),
  ]},
  compact:{ core:[120,56], contact:[88,83], sheets:[
    poly('shadow',37,99,48,73,64,59,76,31,97,24,134,27,149,37,150,48,138,47,135,40,111,37,98,41,90,56,96,69,132,74,142,63,155,62,154,77,139,88,100,89,82,104,50,111),
    poly('ceramic',53,72,70,58,81,34,99,28,132,31,143,38,143,45,137,45,132,37,107,34,94,39,86,57,90,70,72,82),
    poly('bone',75,46,82,34,100,28,130,31,133,35,105,32,89,36,82,47),
    poly('graphite',47,91,67,75,94,74,107,82,90,99,71,108,47,105),
    poly('steel',68,89,86,79,102,81,96,88,77,99,65,100),
    poly('rim',103,77,132,79,144,67,151,65,148,74,137,84,106,84),
    poly('marker',135,83,146,74,149,70,149,76,139,85,132,86),
    poly('pin',61,84,67,81,71,85,65,89),
  ]},
  bullpup:{ core:[128,57], contact:[86,87], sheets:[
    poly('shadow',31,89,41,50,63,33,90,34,110,24,147,32,161,45,158,51,147,47,141,41,118,39,108,49,105,66,117,76,145,73,160,63,169,68,153,87,113,94,98,108,59,116,40,105),
    poly('graphite',38,89,49,52,65,39,90,40,104,31,106,43,98,59,103,79,113,90,95,105,62,110,44,100),
    poly('ceramic',49,53,65,37,89,39,100,34,97,51,88,64,70,70,50,67),
    poly('bone',103,37,114,27,143,33,157,45,153,49,143,44,119,38,110,44),
    poly('steel', 40,87,54,73,77,74,95,87,90,99,66,105,48,99),
    poly('ceramic',104,76,117,81,144,77,161,66,164,70,150,84,113,91),
    poly('rim',110,83,147,78,155,72,152,79,146,83,115,88),
    poly('marker',62,55,76,47,86,48,81,53,67,61),
    poly('pin',62,93,74,90,76,95,65,98),
  ]},
  scout:{ core:[154,56], contact:[95,75], sheets:[
    poly('shadow',37,97,48,67,64,50,111,38,150,23,163,25,182,46,177,49,165,41,156,36,129,52,126,64,156,74,172,64,180,61,185,69,162,85,126,82,106,79,81,100,52,110),
    poly('graphite',49,95,57,69,82,56,119,49,124,62,112,78,80,96,51,105),
    poly('ceramic',65,55,117,41,151,27,162,29,174,42,158,35,151,34,123,48,79,63),
    poly('bone',111,42,150,25,162,27,171,37,157,32,149,32,119,45),
    poly('steel',59,81,75,68,112,62,117,68,108,75,80,82,66,93),
    poly('ceramic',115,73,129,70,157,78,176,66,180,69,161,82,129,79),
    poly('rim',81,54,113,46,118,47,110,50,77,58),
    poly('marker',132,42,147,34,153,34,147,38,130,48),
    poly('pin',75,76,81,73,83,77,77,81),
  ]},
};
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

const materials={
  ember:{shadow:'#171d24',graphite:'#303943',steel:'#576b75',ceramic:'#aa9b83',bone:'#d3c3a2',rim:'#8b6656',marker:'#ed985d',core:'#ffe5a7',pin:'#96a7a5'},
  frost:{shadow:'#172029',graphite:'#2f414f',steel:'#567484',ceramic:'#94b1ba',bone:'#c9dedb',rim:'#45697a',marker:'#77c8dc',core:'#d3fcff',pin:'#a7c7ce'},
};

const sleeve = [
  poly('shadow',1,137,15,114,42,91,63,86,78,92,84,105,100,135),
  poly('graphite',7,137,24,112,44,96,57,95,68,103,78,133),
  poly('steel',17,128,30,112,44,101,47,104,33,121,25,133),
  poly('rim',34,119,43,106,48,107,45,114,39,123),
  poly('shadow',31,137,50,115,56,114,63,123,67,134),
  poly('steel',51,111,59,101,68,101,73,107,64,118,61,125,54,122),
];
const palm = [
  poly('shadow',47,102,51,87,60,79,73,79,81,87,76,105,67,116,56,117),
  poly('steel',52,101,54,91,65,85,72,87,73,94,65,111,57,112),
  poly('graphite',57,103,61,96,66,94,69,98,66,105,61,110),
  poly('ceramic',57,94,61,86,66,84,69,88,66,94,61,97),
  poly('bone',62,87,65,82,69,82,72,86,68,89),
  poly('ceramic',69,92,73,85,77,85,79,88,77,94,73,98),
  poly('pin',57,103,61,101,63,104,59,108),
];

function viewRig(rig: Rig) {
  const [rx,ry]=rig.core,[hx,hy]=rig.contact;
  const polygons = [
    ...sleeve,
    poly('shadow',75,143,hx-11,hy+28,hx+3,hy+11,hx+12,hy+11,hx+15,hy+23,106,142),
    poly('steel',87,139,hx-3,hy+31,hx+5,hy+19,hx+10,hy+20,hx+10,hy+25,94,141),
    ...rig.sheets,
    poly('rim',rx-13,ry,rx-2,ry-13,rx+10,ry-10,rx+16,ry,rx+5,ry+12,rx-7,ry+8),
    poly('marker',rx-9,ry,rx-1,ry-9,rx+8,ry-7,rx+12,ry,rx+4,ry+8,rx-6,ry+6),
    poly('core',rx-6,ry,rx,ry-6,rx+6,ry-5,rx+9,ry,rx+3,ry+4,rx-4,ry+4),
    ...palm,
    poly('graphite',hx-8,hy+15,hx-3,hy+5,hx+3,hy,hx+13,hy+4,hx+18,hy+11,hx+12,hy+19,hx+1,hy+23),
    poly('steel',hx-5,hy+13,hx,hy+6,hx+8,hy+5,hx+14,hy+10,hx+10,hy+17,hx+1,hy+19),
    poly('ceramic',hx-3,hy+9,hx+1,hy+1,hx+6,hy-2,hx+9,hy+2,hx+5,hy+8),
    poly('bone',hx+4,hy+5,hx+9,hy-2,hx+13,hy-1,hx+15,hy+3,hx+10,hy+8),
    poly('ceramic',hx+11,hy+9,hx+15,hy+3,hx+19,hy+4,hx+20,hy+8,hx+16,hy+12),
    poly('pin',hx+3,hy+15,hx+6,hy+13,hx+9,hy+14,hx+7,hy+17),
  ];
  // Geometric signal ribbon, drawn only for the existing visual pulse.
  return { polygons, pulse: poly('marker',rx+16,ry,rx+24,ry-6,rx+31,ry-3,rx+26,ry,rx+31,ry+3,rx+24,ry+6) };
}
const viewRigs = {
  carbine:viewRig(rigs.carbine),sidearm:viewRig(rigs.sidearm),compact:viewRig(rigs.compact),
  bullpup:viewRig(rigs.bullpup),scout:viewRig(rigs.scout),
} satisfies Record<Tagger, ReturnType<typeof viewRig>>;

export function drawTagger(ctx:CanvasRenderingContext2D,width:number,height:number,model:Tagger,pulse:number,frost:boolean,motion?:TaggerMotion) {
  // Contain the art on narrow surfaces without changing the camera or aim.
  const scale=Math.min(height/300,width/245),kick=motion?.reducedMotion?0:bounded((pulse-.05)*7,0,1);
  const sway=taggerSway(motion), c=Math.cos(sway.roll), s=Math.sin(sway.roll);
  const ax=width*.94+(sway.x+kick*4)*scale,ay=height-124*scale+(sway.y+kick*5)*scale;
  const colors=frost?materials.frost:materials.ember;
  function draw({tint,points}:Poly) {
    ctx.beginPath();
    for(let i=0;i<points.length;i+=2){
      const lx=56-points[i]!,ly=points[i+1]!-103;
      const x=ax+(lx*c-ly*s-56)*scale,y=ay+(lx*s+ly*c+103)*scale;
      if(i)ctx.lineTo(x,y);else ctx.moveTo(x,y);
    }
    ctx.closePath();ctx.fillStyle=colors[tint];ctx.fill();
  }
  const rig=viewRigs[model];
  for(const sheet of rig.polygons)draw(sheet);
  if(pulse>.13&&!motion?.reducedMotion)draw(rig.pulse);
}
