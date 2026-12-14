export type Vec = { x: number; y: number; z: number };
export type Face = { points: Vec[]; color: string; normal?: Vec; details?: Face[]; mark?: string };
export const taggerName = {
  carbine:'Cinder carbine', sidearm:'Flint sidearm', compact:'Drift compact',
  bullpup:'Arc bullpup', scout:'Beacon scout',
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
  function part(cx:number,base:number,cz:number,width:number,height:number,depth:number,lit:string,dark:string,bevel=0) {
    const a=width/2,d=depth/2;
    const ring=(y:number,inset:number)=>[
      position(cx-a+inset,y,cz-d+inset),position(cx+a-inset,y,cz-d+inset),
      position(cx+a-inset,y,cz+d-inset),position(cx-a+inset,y,cz+d-inset),
    ];
    const bottom=ring(base,0),top=ring(base+height,bevel);
    const normals=[direction(0,0,-1),direction(1,0,0),direction(0,0,1),direction(-1,0,0)];
    for(let i=0;i<4;i++){
      const n=(i+1)%4;mesh.push({points:[bottom[i]!,bottom[n]!,top[n]!,top[i]!],color:i%2?dark:lit,
        ...(bevel ? {} : {normal:normals[i]})});
    }
    mesh.push({points:top,color:lit,normal:direction(0,1,0)});
  }
  for(const side of [-1,1]){
    const stride=side*gait*.15;
    part(side*.135,.12,stride,.211,.66,.23,'#42464a','#272b30',.025);
    part(side*.135,0,stride+.055,.228,.17,.34,'#3f454a','#272b30',.028);
    part(side*.135,.40,stride*.7+.115,.153,.12,.064,'#57595a','#444749',.02);
    part(side*.326,.77,.07-stride*.33,.152,.43,.17,'#41474c','#2d3237',.023);
    part(side*.29,1.055,.006,.181,.172,.24,palette.base,'#30353a',.023);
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
  function plate(cx:number,y:number,cz:number,width:number,h:number,depth:number,lit:string,dark:string,cap=.04,taper=0){
    const a=width/2,b=depth/2,u=Math.min(cap,a*.46,b*.46);
    const outline=[[-a+u,-b],[a-u,-b],[a,-b+u],[a,b-u],[a-u,b],[-a+u,b],[-a,b-u],[-a,-b+u]] as const;
    const ring=(y0:number,scale:number)=>outline.map(([px,pz])=>position(cx+px*scale,y0,cz+pz*scale));
    const base=ring(y,1), top=ring(y+h,1-taper);
    for(let i=0;i<8;i++){
      const n=(i+1)%8,[sa,sd]=outline[i]!,[ea,ed]=outline[n]!;
      const ax=ed-sd,az=sa-ea,ay=taper*(ax*sa+az*sd)/h;
      mesh.push({points:[base[i]!,base[n]!,top[n]!,top[i]!],color:i===0||i===1||i>=5?lit:dark,normal:rotate(ax,ay,az)});
    }
    mesh.push({points:top,color:lit,normal:rotate(0,1,0)});
  }
  for(const side of [-1,1]){
    const stride=side*gait*.145,lift=Math.max(0,side*gait)*.055;
    const leg=side*.135;
    plate(leg,lift,stride+.054,.222,.129,.367,mid,shadow,.037,.13);
    plate(leg,lift+.10,stride,.177,.36,.202,mid,shadow,.032,.15);
    plate(leg,.416,stride*.68,.174,.122,.198,joint,shadow,.027,.09);
    plate(leg,.407,stride*.68+.105,.141,.129,.065,shell,joint,.021,.12);
    plate(leg,.51,stride*.38,.213,.28,.238,mid,shadow,.04,.05);
    const handZ=.22-stride*.28;
    plate(side*.315,.938,.007,.158,.266,.186,mid,shadow,.033);
    plate(side*.284,1.091,.012,.173,.147,.219,palette.base,shadow,.052,.17);
    plate(side*.347,.809,handZ*.48,.137,.17,.156,mid,shadow,.041,.14);
    plate(side*.326,.785,handZ,.134,.139,.19,mid,shadow,.03,.17);
    plate(side*.28,.812,handZ+.109,.121,.092,.127,joint,shadow,.025);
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
// Original stylized silhouettes: the carbine has a raised bridge and broad
// shroud; the sidearm has a squared upper and a compact frame. Screen models
// are cosmetic only and have no relationship to tag collision or timing.
const carbine=[
  poly('#171d28',3,117,43,78,81,73,125,94,119,124,3,124),
  poly('#4d5364',10,109,48,80,74,78,57,104,27,124,6,124),
  poly('#191f2c',43,78,42,61,73,47,114,52,134,83,118,107,81,108),
  poly('#383f50',44,63,74,49,114,54,130,80,113,88,77,85),
  poly('#758391',43,64,74,48,114,52,113,58,74,55,52,69),
  poly('#3e495c',101,58,132,44,147,50,151,66,136,79,116,78),
  poly('#919aa5',132,44,147,50,142,54,102,67,101,58),
  poly('#262d39',68,49,71,35,102,31,109,39,106,52,98,51,100,42,79,43,76,51),
  poly('#ffad75',77,65,112,61,114,65,80,71),
  poly('#10151d',119,80,124,86,143,80,147,74,142,74),
  poly('#616d7a',88,94,103,91,121,112,119,124,98,124),
  poly('#e5b18a',89,99,102,96,116,111,113,123,100,123),
  poly('#333c4d',86,111,111,117,120,124,84,124),
];
const sidearm=[
  poly('#343b4b',45,121,52,87,75,73,99,84,108,124,45,124),
  poly('#8c756e',52,101,58,83,83,75,100,91,106,111,90,116,76,105),
  poly('#181f29',62,88,59,61,82,52,124,43,135,56,131,70,102,81,93,105,73,105),
  poly('#596778',59,61,80,51,126,42,136,53,131,68,88,79,63,76),
  poly('#97a5b0',59,61,81,49,126,41,134,46,87,61,65,68),
  poly('#222b39',62,76,90,68,97,76,89,85,91,104,78,109,69,101),
  poly('#ffad75',95,54,122,47,125,51,98,58),
  poly('#1c222b',108,54,114,54,110,67,105,68),
  poly('#1c222b',116,51,122,51,118,64,113,65),
  poly('#4e5769',50,104,72,109,78,124,43,124),
];
const compact=[
  poly('#313948',16,124,39,99,70,83,98,97,103,124),
  poly('#6a7781',37,99,51,86,86,82,94,89,80,104,50,111),
  poly('#232b36',41,76,53,60,106,52,119,60,123,74,112,86,79,91,67,108,52,108),
  poly('#566575',43,75,54,60,106,53,116,60,84,69,55,83),
  poly('#a3aab1',56,60,104,51,112,54,106,59,61,67),
  poly('#1c242d',58,65,57,51,66,47,83,46,87,52,86,56,77,56,75,52,67,54,65,63),
  poly('#ffad75',93,63,113,58,115,63,96,68),
  poly('#27303c',79,81,91,78,94,110,85,118,77,108),
  poly('#ac8270',51,95,67,91,77,99,72,114,60,116,48,107),
];
const bullpup=[
  poly('#303a4b',11,124,41,95,72,83,108,94,126,124),
  poly('#273143',11,89,21,65,72,53,104,55,134,54,141,63,137,75,108,87,79,89,72,113,40,113,30,99),
  poly('#64798a',21,67,70,52,105,53,137,52,140,59,106,65,75,69,30,83),
  poly('#acb2b5',31,69,71,55,91,55,75,62,33,76),
  poly('#121922',24,89,39,80,61,77,61,91,44,100,32,97),
  poly('#313746',73,54,79,42,96,39,102,46,102,54,94,54,93,47,84,49,82,56),
  poly('#ffad75',109,63,135,58,136,62,119,67,110,68),
  poly('#535d68',80,84,96,78,114,91,104,105,91,111,83,100),
  poly('#e2ae92',90,91,103,85,114,99,103,112,93,111,83,100),
  poly('#363e4b',87,105,107,112,114,124,76,124),
];
const scout=[
  poly('#353c4a',0,124,13,99,51,85,81,95,113,124),
  poly('#28303e',8,93,24,76,57,71,72,58,99,53,111,69,93,82,70,94,58,112,35,111,40,96),
  poly('#786d5f',10,89,26,76,56,70,71,58,99,53,106,61,84,74,47,95,26,99),
  poly('#506275',93,54,162,28,173,29,174,36,110,65,102,68),
  poly('#939eab',95,54,162,27,173,29,158,33,101,58),
  poly('#1e2635',47,57,57,43,99,26,115,24,123,30,122,40,110,47,66,66),
  poly('#596b7f',54,49,100,27,115,24,121,28,111,34,67,56,57,57),
  poly('#111a26',52,48,62,45,68,49,67,58,59,64,50,61,47,54),
  poly('#ffad75',52,51,60,49,64,53,62,58,55,60,50,56),
  poly('#b88a72',75,87,89,80,103,94,98,109,84,108,73,98),
  poly('#30394d',79,103,101,111,113,124,78,124),
];
const panels={carbine,sidearm,compact,bullpup,scout};
const tip={carbine:[148,56],sidearm:[133,52],compact:[120,66],bullpup:[140,62],scout:[173,31]} as const;
export function drawTagger(ctx:CanvasRenderingContext2D,width:number,height:number,model:Tagger,pulse:number,frost:boolean) {
  const scale=Math.min(height/300,width/530);
  const kick=Math.max(0,Math.min(1,(pulse-.05)*7));
  const ax=width*.94+kick*4,ay=height-124*scale+kick*5;
  const tint=frost?'#8cd4ff':'#ffb16d';
  const draw=({tint:color,points}:Poly)=>{
    ctx.beginPath();
    for(let i=0;i<points.length;i+=2){
      const x=ax-points[i]!*scale,y=ay+points[i+1]!*scale;
      if(i)ctx.lineTo(x,y);else ctx.moveTo(x,y);
    }
    ctx.closePath();ctx.fillStyle=color==='#ffad75'?tint:color;ctx.fill();
  };
  if(pulse>.13){
    const [x,y]=tip[model];
    draw(poly(tint,x-4,y,x+14,y-12,x+11,y-1,x+20,y+4,x+8,y+7,x+12,y+15));
  }
  for(const panel of panels[model]) draw(panel);
}
