import {
  BackSide, BoxGeometry, BufferGeometry, CanvasTexture, Color, CylinderGeometry, DataTexture, DoubleSide, Float32BufferAttribute, Group, InstancedMesh,
  Mesh, LinearFilter, LinearMipmapLinearFilter, MeshBasicMaterial, MeshStandardMaterial, Object3D, PlaneGeometry, RepeatWrapping, RGBAFormat,
  SphereGeometry, SRGBColorSpace, type Texture, type Scene,
} from 'three';

import {mountScraplineRedBasin} from './scraplineRedBasinScene';
import { SCRAPLINE_CELL_METRES } from './scraplineSimulation';
import {
  buildScraplineProvingGroundMesh,planScraplineProvingMarks,sampleScraplineProvingGround,
  SCRAPLINE_PROVING_GROUND_HALF_EXTENT_METRES,
} from './scraplineProvingGround';

type Vec=readonly [number,number,number];
type Style='concrete'|'iron'|'oxide'|'sand'|'rubber'|'optic'|'primer'|'black'|'ivory'|'lamp';
type Piece={style:Style;center:Vec;size:Vec;yaw?:number;shape?:'box'|'round';surface?:true};
const piece=(style:Style,center:Vec,size:Vec,extra:Partial<Pick<Piece,'yaw'|'shape'|'surface'>>={}):Piece=>({style,center,size,...extra});

// All coordinates are in craft-cell units. Walls and equipment start outside
// the game's center-position clamp, with room for an overhanging chassis and
// the follow camera. Everything inside the limits is pavement marking only.
export const scraplineArenaOverhang=5;
export function planScraplineDriveArena(extent:number) {
  if(!Number.isFinite(extent)||extent<20||extent>66)throw new RangeError('Unexpected Scrapline field size');
  const p:Piece[]=[];
  const inner=extent-1.42, outer=extent+scraplineArenaOverhang;
  function paint(style:Style,x:number,z:number,w:number,d:number,yaw=0) {
    p.push(piece(style,[x,.005,z],[w,.009,d],{surface:true,yaw}));
  }
  for(const sign of [-1,1]){
    paint('sand',sign*inner,0,.085,inner*2);
    paint('sand',0,sign*inner,inner*2,.085);
    paint('black',sign*(inner+.42),0,.41,inner*2+.80);
    paint('black',0,sign*(inner+.42),inner*2+.80,.41);
    for(let i=-Math.floor(inner-1);i<=inner-1;i+=2.4){
      paint('sand',sign*(inner+.42),i,.32,.78,Math.PI/7);
      paint('sand',i,sign*(inner+.42),.78,.32,-Math.PI/7);
    }
    for(const lane of [-7,7]){
      paint('ivory',lane,sign*(inner-2),2.6,.12);
      paint('ivory',lane-1.3,sign*(inner-3),.12,2);
      paint('ivory',lane+1.3,sign*(inner-3),.12,2);
    }
  }
  for(let z=-extent+5;z<=extent-4;z+=4.5)paint('ivory',0,z,.10,1.55);
  // Large painted lanes with flush joints, not physical hazards.
  for(let i=-extent+4;i<=extent-4;i+=5.5){
    paint('black',i,0,.022,(extent-3)*2);
    paint('black',0,i,(extent-3)*2,.022);
  }
  for(const x of [-10.5,10.5])for(let i=-4;i<=4;i++)paint('primer',x,i*1.3,.28,.62,Math.PI/4);
  for(const sign of [-1,1]){
    const x=sign*(outer+2.55);
    p.push(piece('concrete',[x,.34,0],[4.3,.68,extent*2.15]));
    p.push(piece('iron',[x,1.05,0],[.22,.14,extent*2.16]));
    p.push(piece('iron',[x,2.38,0],[.22,.14,extent*2.16]));
    for(let z=-extent;z<=extent+.1;z+=5.6){
      p.push(piece('rubber',[x,.59,z],[1.16,.53,1.08]));
      p.push(piece('iron',[x,1.72,z],[.36,2.45,.36]));
      p.push(piece('lamp',[x,3.01,z],[.28,.12,.43]));
    }
    // Offset utility sheds and concrete drums make the lateral axes distinct.
    const buildingX=sign*(outer+9.4),buildingZ=sign*(extent*.14+3.1);
    p.push(piece(sign>0?'oxide':'iron',[buildingX,2.2,buildingZ],[9.2,4.4,17.4]));
    p.push(piece('rubber',[buildingX,4.53,buildingZ],[9.9,.26,18]));
    for(let i=-4;i<=4;i++){
      const ribZ=buildingZ+i*1.75;
      p.push(piece('iron',[buildingX-sign*4.68,2.27,ribZ],[.15,4.15,.095]));
      p.push(piece('optic',[buildingX-sign*4.72,3.21,ribZ],[.16,.46,1.04]));
    }
    for(const z of [-extent*.68,extent*.62]){
      const siteX=sign*(outer+7.7);
      p.push(piece('concrete',[siteX,.35,z],[5.3,.70,4.5]));
      p.push(piece('sand',[siteX,2.82,z],[4.1,5.08,4.1],{shape:'round'}));
      p.push(piece('rubber',[siteX,5.43,z],[3.58,.26,3.58],{shape:'round'}));
      p.push(piece('iron',[siteX,1.14,z],[4.16,.19,4.16],{shape:'round'}));
      p.push(piece('iron',[siteX,3.96,z],[4.16,.19,4.16],{shape:'round'}));
    }
  }
  for(const sign of [-1,1]){
    const z=sign*(outer+6.6);
    // West/east apron gantry spans x, but is wholly beyond both goal lines.
    const dock=sign<0?'oxide':'iron';
    p.push(piece('concrete',[0,.38,z],[extent*1.6,.76,9.3]));
    p.push(piece(dock,[0,8.35,z],[extent*1.56,1.20,1.89]));
    p.push(piece('iron',[0,9.26,z],[extent*1.58,.31,2.15]));
    p.push(piece('rubber',[0,7.53,z],[extent*1.58,.24,2.15]));
    for(const x of [-extent*.74,extent*.74]){
      p.push(piece('iron',[x,4.05,z],[1.58,8.08,2.8]));
      p.push(piece('rubber',[x,1.09,z],[2.28,2.1,3.41]));
      p.push(piece('sand',[x,6.11,z-sign*1.44],[1.37,.28,.17]));
    }
    for(let x=-extent*.69;x<=extent*.69;x+=3.1){
      p.push(piece('rubber',[x,8.35,z-sign*.97],[1.03,.37,.09]));
      p.push(piece('lamp',[x,7.34,z-sign*.50],[.62,.17,.48]));
    }
    const backdrop=sign*(outer+16.8);
    for(const [center,width,height,depth,style] of [
      [extent*.45,extent*.63,7.2,3.9,'oxide'],[-extent*.40,extent*.84,7.8,4.4,'iron'],
    ] as const){
      const front=backdrop-sign*depth/2;
      p.push(piece(style,[center,height/2,backdrop],[width,height,depth]));
      p.push(piece('rubber',[center,height+.12,backdrop],[width+.22,.24,depth+.30]));
      p.push(piece('iron',[center,1.05,front-sign*.10],[width,.41,.26]));
      p.push(piece('rubber',[center,5.75,front-sign*.10],[width-.60,.91,.20]));
      for(let x=center-width/2+.92;x<center+width/2-.63;x+=2.8){
        p.push(piece('optic',[x,5.75,front-sign*.24],[1.68,.56,.11]));
        p.push(piece('iron',[x+.98,3.1,front-sign*.13],[.12,4.65,.18]));
      }
      for(const x of [center-width*.26,center+width*.28]){
        p.push(piece('rubber',[x,2.52,front-sign*.15],[3.22,4.75,.24]));
        for(let y=.45;y<=4.74;y+=.53)
          p.push(piece('iron',[x,y,front-sign*.29],[2.83,.11,.08]));
        p.push(piece('lamp',[x,5,front-sign*.39],[.49,.12,.32]));
      }
      p.push(piece('iron',[center, height+.80,backdrop],[width*.31,1.15,depth*.72]));
    }
    const trolleyX=sign*extent*.35;
    p.push(piece('sand',[trolleyX,7.02,z],[2.8,.56,1.2]));
    p.push(piece('rubber',[trolleyX,6.03,z],[.16,1.5,.15]));
    p.push(piece('iron',[trolleyX,5.12,z],[.63,.37,.31]));
    for(const x of [-extent*.56,extent*.57]){
      const stackZ=sign*(outer+2.10);
      p.push(piece('rubber',[x,.16,stackZ],[3.20,.32,1.84]));
      p.push(piece('oxide',[x,1.08,stackZ],[2.85,1.65,1.62]));
      for(const side of [-1,1]){
        p.push(piece('iron',[x+side*1.12,1.11,stackZ-sign*.83],[.11,1.47,.10]));
        p.push(piece('sand',[x+side*.97,1.78,stackZ-sign*.83],[.27,.14,.12]));
      }
    }
  }
  return p;
}

const hash=(n:number)=>{n^=n>>>16;n=Math.imul(n,0x45d9f3b);n^=n>>>13;return (n>>>0)/4294967295;};
function grain() {
  const size=128,rgb=new Uint8Array(size*size*4),relief=new Uint8Array(rgb.length);
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const i=(y*size+x)*4;
    const block=hash(Math.floor(x/11)+Math.floor(y/15)*19);
    const speck=hash(x+y*size), chip=speck>.956?.19:0;
    const m=Math.round(171+23*(block-.5)+24*(speck-.5)+16*chip);
    rgb[i]=m;rgb[i+1]=m+3;rgb[i+2]=m+4;rgb[i+3]=255;
    const bump=Math.round(111+74*(speck-.5)+34*block+80*chip);
    relief[i]=bump;relief[i+1]=bump;relief[i+2]=bump;relief[i+3]=255;
  }
  const map=new DataTexture(rgb,size,size,RGBAFormat);map.colorSpace=SRGBColorSpace;
  const bump=new DataTexture(relief,size,size,RGBAFormat);
  for(const texture of [map,bump]){
    texture.wrapS=texture.wrapT=RepeatWrapping;
    texture.repeat.set(23,23);texture.anisotropy=8;texture.generateMipmaps=true;texture.needsUpdate=true;
    texture.magFilter=LinearFilter;texture.minFilter=LinearMipmapLinearFilter;
  }
  return {map,bump};
}
function signTexture(text:string, color:string) {
  const canvas=document.createElement('canvas');canvas.width=768;canvas.height=192;
  const ctx=canvas.getContext('2d');if(!ctx)return null;
  ctx.fillStyle='#19242c';ctx.fillRect(0,0,768,192);
  ctx.strokeStyle=color;ctx.lineWidth=7;ctx.strokeRect(12,12,744,168);
  ctx.fillStyle='#b7c6cb';ctx.font='700 27px system-ui';ctx.fillText('SCRAPLINE  /  MATERIALS RECOVERY',44,62);
  ctx.fillStyle=color;ctx.font='800 61px system-ui';ctx.fillText(text,42,132);
  const texture=new CanvasTexture(canvas);texture.colorSpace=SRGBColorSpace;
  return texture;
}
export function scraplineContactMap(){
  const size=64,data=new Uint8Array(size*size*4);
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const d=Math.hypot((x+.5)/size*2-1,(y+.5)/size*2-1),i=(y*size+x)*4;
    data[i]=5;data[i+1]=9;data[i+2]=12;
    data[i+3]=Math.round(199*Math.max(0,1-d*d)**2);
  }
  const texture=new DataTexture(data,size,size,RGBAFormat);texture.needsUpdate=true;
  return texture;
}

/** Atmospheric enclosure and distant terrain only. No physical terrain is
 * introduced, and the near ridge skirt stays beyond the depot structures. */
function mountDepotHorizon(group:Group,extent:number) {
  const skyGeom=new SphereGeometry(232,56,28);
  const position=skyGeom.getAttribute('position'),colors:number[]=[];
  const horizon=new Color(0x9ba5a2),zenith=new Color(0x4c6984),warm=new Color(0xf1a765);
  const dump=new Color();
  for(let i=0;i<position.count;i++){
    const bx=position.getX(i)/232,by=position.getY(i)/232,bz=position.getZ(i)/232;
    const elevation=Math.max(0,by);
    dump.copy(horizon).lerp(zenith,Math.min(1,Math.pow(elevation,.71)*1.46));
    const amber=Math.max(0,.63*bx+.38*by+.67*bz);
    dump.lerp(warm,Math.pow(amber,12)*.29);
    colors.push(dump.r,dump.g,dump.b);
  }
  skyGeom.setAttribute('color',new Float32BufferAttribute(colors,3));
  const sky=new Mesh(skyGeom,new MeshBasicMaterial({vertexColors:true,side:BackSide,fog:false,depthWrite:false}));
  sky.renderOrder=-8;group.add(sky);

  const tiers=[
    {radius:extent+51,base:0x647370,height:15,wave:.46,shift:2.4},
    {radius:extent+71,base:0x829092,height:25,wave:.51,shift:0},
  ];
  const terrain=tiers.map(({radius,base,height,wave,shift})=>{
    const meshGeo=new BufferGeometry(),verts:number[]=[],tints:number[]=[],triangles:number[]=[];
    const n=96,rows=5,color=new Color(base);
    for(let i=0;i<=n;i++){
      const angle=Math.PI*2*i/n;
      const ridge=(Math.sin(angle*3+shift)*.30+Math.sin(angle*7+1.5+shift)*.15
        +Math.sin(angle*13+2+shift)*.08+Math.sin(angle*23+1.8)*.047+wave)*height;
      const peak=3+Math.max(0,ridge);
      for(let j=0;j<rows;j++){
        const d=radius+(j-2.0)*5,ys=[-.4,peak*.36,peak,peak*.56,-1];
        const rise=ys[j]!;
        verts.push(Math.cos(angle)*d,rise,Math.sin(angle)*d);
        dump.copy(color).multiplyScalar(j===0?.75:j===1?.92:j===2?1.10:j===3?.94:.87);
        tints.push(dump.r,dump.g,dump.b);
        if(i&&j){const q=(i-1)*rows+j;triangles.push(q-1,q,q+rows-1,q,q+rows,q+rows-1);}
      }
    }
    meshGeo.setAttribute('position',new Float32BufferAttribute(verts,3));
    meshGeo.setAttribute('color',new Float32BufferAttribute(tints,3));meshGeo.setIndex(triangles);
    const landscape=new Mesh(meshGeo,new MeshBasicMaterial({side:DoubleSide,vertexColors:true}));
    group.add(landscape);return landscape;
  });
  return ()=>{
    sky.geometry.dispose();sky.material.dispose();
    for(const mesh of terrain){mesh.geometry.dispose();mesh.material.dispose();}
  };
}

/** Builds the practice mesh and paint from the same deterministic field queried by the vehicle. */
function mountPracticeTerrain(group:Group,base:MeshStandardMaterial){
  const cell=SCRAPLINE_CELL_METRES;
  const data=buildScraplineProvingGroundMesh(),positions=data.positions;
  const colors=new Float32Array(positions.length);
  const surface=new Color(0xb9c4c0),hill=new Color(0x918675),rough=new Color(0x9b7d63),ink=new Color();
  for(let i=0;i<positions.length;i+=3){
    const x=positions[i]!,y=positions[i+1]!;
    ink.copy(surface).lerp(x<0?hill:rough,Math.min(.92,Math.max(0,(Math.abs(x)-5)*.11)+(x<0?y*.18:0)));
    ink.toArray(colors,i);
    positions[i]=x/cell;positions[i+1]=y/cell;positions[i+2]=positions[i+2]!/cell;
  }
  const geo=new BufferGeometry();
  geo.setAttribute('position',new Float32BufferAttribute(positions,3));
  geo.setAttribute('color',new Float32BufferAttribute(colors,3));
  geo.setAttribute('uv',new Float32BufferAttribute(data.uvs,2));geo.setIndex(Array.from(data.indices));
  geo.computeVertexNormals();
  const mat=base.clone();mat.color.setHex(0xc3cbc7);mat.vertexColors=true;
  const hillMesh=new Mesh(geo,mat);group.add(hillMesh);
  const stripe={
    ivory:new MeshStandardMaterial({color:0xc2ceb7,roughness:.82,side:DoubleSide}),
    sand:new MeshStandardMaterial({color:0xd9a760,roughness:.83,side:DoubleSide}),
    primer:new MeshStandardMaterial({color:0xb26b52,roughness:.86,side:DoubleSide}),
  };
  const stores={ivory:[] as number[],sand:[] as number[],primer:[] as number[]};
  const vertex=(out:number[],x:number,z:number)=>out.push(x/cell,(sampleScraplineProvingGround(x,z)+.016)/cell,z/cell);
  for(const [x1,z1,x2,z2,width,style] of planScraplineProvingMarks()){
    const n=Math.hypot(x2-x1,z2-z1);
    const dx=(z2-z1)*width/(2*n),dz=(x1-x2)*width/(2*n),steps=Math.ceil(n/.24),store=stores[style];
    for(let i=0;i<steps;i++){
      const a=i/steps,b=(i+1)/steps,
        ax=x1+(x2-x1)*a,az=z1+(z2-z1)*a,bx=x1+(x2-x1)*b,bz=z1+(z2-z1)*b;
      vertex(store,ax-dx,az-dz);vertex(store,ax+dx,az+dz);vertex(store,bx-dx,bz-dz);
      vertex(store,bx-dx,bz-dz);vertex(store,ax+dx,az+dz);vertex(store,bx+dx,bz+dz);
    }
  }
  const stripes=Object.entries(stores).map(([style,verts])=>{
    const g=new BufferGeometry();g.setAttribute('position',new Float32BufferAttribute(verts,3));g.computeVertexNormals();
    const mesh=new Mesh(g,stripe[style as keyof typeof stripe]);group.add(mesh);return mesh;
  });
  return ()=>{
    geo.dispose();mat.dispose();
    for(const mesh of stripes)mesh.geometry.dispose();
    for(const value of Object.values(stripe))value.dispose();
  };
}

export function mountScraplineDriveArena(
  extent:number, options:{terrain?:'proving-ground'|'red-basin';scene?:Scene;invalidate?:()=>void} = {},
) {
  if(options.terrain==='red-basin'&&options.scene){
    const basin=mountScraplineRedBasin(options.scene,options.invalidate??(()=>{}));
    const mask=scraplineContactMap(),geo=new PlaneGeometry(1,1);
    const mat=new MeshBasicMaterial({map:mask,transparent:true,opacity:.7,depthWrite:false,side:DoubleSide});
    const marks=[new Mesh(geo,mat),new Mesh(geo,mat)];
    for(const mark of marks){mark.rotation.x=-Math.PI/2;mark.visible=false;basin.group.add(mark);}
    return {
      group:basin.group,
      setContact(slot:0|1,x:number,z:number,diameter:number,visible=true){
        const mark=marks[slot]!;mark.visible=visible;mark.scale.set(diameter*.56,diameter*.56,1);
        mark.position.set(x,basin.heightInCells(x,z)+.034,z);
      },
      dispose(){basin.dispose();mask.dispose();geo.dispose();mat.dispose();},
    };
  }
  const practice=options.terrain==='proving-ground';
  if(practice&&Math.abs(extent*SCRAPLINE_CELL_METRES-SCRAPLINE_PROVING_GROUND_HALF_EXTENT_METRES)>.01){
    throw new RangeError('Scrapline proving ground boundary must agree with the rendered heightfield');
  }
  const group=new Group(), dummy=new Object3D(), textures:Texture[]=[];
  const disposeHorizon=mountDepotHorizon(group,extent);
  const stock={box:new BoxGeometry(1,1,1),round:new CylinderGeometry(.5,.5,1,20)};
  const paving=new PlaneGeometry(1,1),sign=new PlaneGeometry(1,1);
  const m=(color:number,roughness:number,metalness:number)=>new MeshStandardMaterial({color,roughness,metalness});
  const materials={
    concrete:m(0x5d6160,.91,.08),iron:m(0x3c5961,.55,.49),oxide:m(0x865443,.84,.27),
    sand:m(0xe4aa67,.70,.19),rubber:m(0x202c33,.92,.05),optic:m(0x688289,.43,.45),
    primer:m(0x926348,.89,.16),black:m(0x2a3336,.9,.09),ivory:m(0xc3bca4,.82,.1),
    lamp:new MeshBasicMaterial({color:0xffce88}),
  };
  const {map,bump}=grain();textures.push(map,bump);
  const base=new MeshStandardMaterial({color:new Color(0x7d8b8b),map,bumpMap:bump,bumpScale:.061,roughness:.88,metalness:.10});
  const ground=new Mesh(paving,base);ground.rotation.x=-Math.PI/2;
  ground.position.y=-.018;ground.scale.set(extent*4,extent*4,1);group.add(ground);
  const disposePractice=practice?mountPracticeTerrain(group,base):undefined;
  const plans=new Map<string,Piece[]>();
  for(const shape of planScraplineDriveArena(extent)){
    // Remove the flat depot stripes in the practice footprint. They would
    // cross the grade or disappear inside the rendered hill.
    if(practice&&shape.surface)continue;
    const code=(shape.shape??'box')+':'+shape.style;
    if(!plans.has(code))plans.set(code,[]);
    plans.get(code)!.push(shape);
  }
  const batches:InstancedMesh[]=[];
  for(const set of plans.values()){
    const sample=set[0]!, batch=new InstancedMesh(stock[sample.shape??'box'],materials[sample.style],set.length);
    for(const [i,p] of set.entries()){
      dummy.position.set(...p.center);dummy.rotation.set(0,p.yaw??0,0);dummy.scale.set(...p.size);
      dummy.updateMatrix();batch.setMatrixAt(i,dummy.matrix);
    }
    batch.computeBoundingSphere();group.add(batch);batches.push(batch);
  }
  const misc:MeshBasicMaterial[]=[];
  for(const [i,text] of ['RECLAIM 02','RECLAIM 01'].entries()){
    const texture=signTexture(practice?(i?'TEST RANGE':'PROVING GROUND'):text,i?'#e7b276':'#a2ccd1');
    if(!texture)continue;
    textures.push(texture);
    const material=new MeshBasicMaterial({map:texture});misc.push(material);
    const mounted=new Mesh(sign,material);
    const s=i?1:-1;mounted.position.set(0,8.37,s*(extent+scraplineArenaOverhang+5.60));
    mounted.scale.set(8.7,2.17,1);mounted.rotation.y=i?Math.PI:0;group.add(mounted);
  }
  const mask=scraplineContactMap();textures.push(mask);
  const contactMaterial=new MeshBasicMaterial({map:mask,transparent:true,opacity:.75,depthWrite:false,side:DoubleSide});
  const contacts=[new Mesh(paving,contactMaterial),new Mesh(paving,contactMaterial)];
  for(const spot of contacts){
    spot.rotation.x=-Math.PI/2;spot.position.y=.019;spot.visible=false;group.add(spot);
  }
  return {
    group,
    setContact(slot:0|1,x:number,z:number,diameter:number,visible=true){
      const spot=contacts[slot]!;spot.visible=visible;
      spot.position.x=x;spot.position.z=z;spot.scale.set(diameter,diameter,1);
      if(practice){
        const cell=SCRAPLINE_CELL_METRES;
        spot.position.y=sampleScraplineProvingGround(x*cell,z*cell)/cell+.028;
      }
    },
    dispose(){
      disposePractice?.();disposeHorizon();
      group.removeFromParent();for(const batch of batches)batch.dispose();
      for(const value of [...Object.values(stock),paving,sign,...Object.values(materials),...misc,base,contactMaterial,...textures])value.dispose();
    },
  };
}

export function scraplineChaseFrame(position:Vec, yaw:number, scale:number, extent:number) {
  const forwardX=Math.sin(yaw), forwardZ=Math.cos(yaw);
  const range=Math.max(8.7,Math.min(49,scale*.67));
  // Tight near the apron so the structure behind the boundary does not
  // block the chase camera. Favor looking down the route over the chassis.
  const safe=Math.max(4.5,Math.min(range,extent+4.0-Math.max(Math.abs(position[0]),Math.abs(position[2]))+range*.28));
  return {
    eye:[position[0]-forwardX*safe, Math.max(4.3,position[1]+safe*.38+1), position[2]-forwardZ*safe] as Vec,
    target:[position[0]+forwardX*Math.max(3.2,safe*.56),position[1]+1.66,
      position[2]+forwardZ*Math.max(3.2,safe*.56)] as Vec,
  };
}
