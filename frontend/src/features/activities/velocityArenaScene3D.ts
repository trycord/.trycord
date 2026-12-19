import {
  AmbientLight, BoxGeometry, BufferGeometry, Color, ConeGeometry, CylinderGeometry, DirectionalLight,
  Float32BufferAttribute, Group, InstancedMesh, LineBasicMaterial, LineSegments, Mesh, MeshBasicMaterial,
  MeshStandardMaterial, Object3D, OrthographicCamera, PlaneGeometry, Scene,
} from 'three';
import { openAetherThreeRenderer } from './clientThreeRenderer';
import { createVelocityPartAssets, velocityBuilderGarageLayout, velocityPartRecipes } from './velocityBuilderScene3D';
import { arenaModuleSize, type ArenaState } from './velocityArena';
import { LAB_GRID, labBounds, labObstacles } from './velocityModular';

const units=.05, moduleScale=arenaModuleSize*units/1.1;
const w=labBounds.w*units,h=labBounds.h*units;
export const arenaWorldPoint=(x:number,y:number)=>[x*units-w/2,y*units-h/2] as const;

export async function openVelocityArenaScene3D(root:HTMLElement,signal:AbortSignal,onError:(error:unknown)=>void) {
  let repaint=()=>{};
  const renderer=await openAetherThreeRenderer(root,{signal,backend:'webgl2',maxPixelRatio:1.35,onError,onBackendChange:()=>repaint()});
  const scene=new Scene(),camera=new OrthographicCamera(-12,12,8,-8,.1,120);
  scene.background=new Color('#101722');
  scene.add(new AmbientLight(0xc8e0ff,1.8));
  const sun=new DirectionalLight(0xffdfca,3.8);sun.position.set(6,10,5);scene.add(sun);
  const fill=new DirectionalLight(0x9addee,1.65);fill.position.set(-7,5,-4);scene.add(fill);
  const {stock,paints}=createVelocityPartAssets();
  const floorGeo=new PlaneGeometry(w,h), block=new BoxGeometry(1,1,1), trace=new CylinderGeometry(.018,.018,1,6),
    arrow=new ConeGeometry(.14,.46,3),cap=new CylinderGeometry(.12,.12,.08,12),floorMark=new CylinderGeometry(.86,.86,.025,32);
  const floor=new MeshStandardMaterial({color:0x263645,roughness:.89,metalness:.1});
  const divider=new MeshStandardMaterial({color:0x586776,roughness:.48,metalness:.5});
  const armor=new MeshStandardMaterial({color:0x697f89,roughness:.45,metalness:.4});
  const hazard=new MeshBasicMaterial({color:0xe39262});
  const lamp=[new MeshBasicMaterial({color:0x90f7ee}),new MeshBasicMaterial({color:0xff7c8a})] as const;
  const dark=[new MeshStandardMaterial({color:0x1b4d57,roughness:.6}),new MeshStandardMaterial({color:0x591e30,roughness:.6})] as const;
  const floorMesh=new Mesh(floorGeo,floor);floorMesh.rotation.x=-Math.PI/2;scene.add(floorMesh);
  const lineGeo=new BufferGeometry(),linePaint=new LineBasicMaterial({color:0x3c5a70});
  const grid:number[]=[];
  for(let x=-w/2;x<=w/2+.001;x+=1.2)grid.push(x,.006,-h/2,x,.006,h/2);
  for(let z=-h/2;z<=h/2+.001;z+=1.2)grid.push(-w/2,.006,z,w/2,.006,z);
  lineGeo.setAttribute('position',new Float32BufferAttribute(grid,3));scene.add(new LineSegments(lineGeo,linePaint));
  function box(x:number,y:number,z:number,a:number,b:number,c:number,m:MeshStandardMaterial|MeshBasicMaterial) {
    const mesh=new Mesh(block,m);mesh.position.set(x,y,z);mesh.scale.set(a,b,c);scene.add(mesh);return mesh;
  }
  for(const z of [-h/2,h/2]){
    box(0,.15,z,w,.30,.18,divider);
    box(0,.307,z,w,.018,.065,hazard);
  }
  for(const x of [-w/2,w/2]){
    box(x,.15,0,.18,.30,h,divider);
    box(x,.307,0,.065,.018,h,hazard);
  }
  for(const cover of labObstacles){
    const [x,z]=arenaWorldPoint(cover.x+cover.w/2,cover.y+cover.h/2),a=cover.w*units,b=cover.h*units;
    box(x,.45,z,a,.9,b,divider);
    box(x,.92,z,a*.94,.11,b*.94,armor);
    for(const k of [-.36,0,.36])box(x+k*a,1,z,.17,.028,b*.85,hazard);
  }
  const max=new Map<string,number>(),parts=new Map<string,typeof velocityPartRecipes.core[number]>();
  for(const recipe of Object.values(velocityPartRecipes)){
    const per=new Map<string,number>();
    for(const part of recipe){const id=part.shape+'-'+part.paint;parts.set(id,part);per.set(id,(per.get(id)??0)+1);}
    for(const [id,count] of per)max.set(id,Math.max(max.get(id)??0,count));
  }
  const partMatrix=new Object3D();
  const actors=lamp.map((accent,team)=>{
    const actor=new Group(),craft=new Group(),batches=new Map<string,InstancedMesh>();
    for(const [id,part] of parts){
      const mesh=new InstancedMesh(stock[part.shape],part.paint==='amber'?accent:paints[part.paint],LAB_GRID**2*max.get(id)!);
      mesh.frustumCulled=false;mesh.count=0;craft.add(mesh);batches.set(id,mesh);
    }
    craft.scale.setScalar(moduleScale);
    const footprint=new Mesh(floorMark,dark[team]!);footprint.position.y=.019;
    const heading=new Mesh(arrow,accent);heading.position.set(.66,.27,0);heading.rotation.z=-Math.PI/2;
    const signal=new Mesh(cap,accent);signal.position.y=.58;
    actor.add(craft,footprint,heading,signal);scene.add(actor);
    let known:ArenaState['player']['grid']|undefined;
    return {actor,batches,update({grid,core,body}:ArenaState['player']){
      const [x,z]=arenaWorldPoint(body.x,body.y);
      actor.position.set(x,0,z);actor.rotation.y=-body.angle;
      signal.visible=core>0;heading.visible=core>0;
      if(grid===known)return;
      known=grid;
      for(const batch of batches.values())batch.count=0;
      for(const part of velocityBuilderGarageLayout(grid).tiles) for(const recipe of velocityPartRecipes[part.kind]){
        const batch=batches.get(recipe.shape+'-'+recipe.paint)!;
        partMatrix.position.set(part.x+recipe.at[0],.07+recipe.at[1],part.z+recipe.at[2]);
        partMatrix.rotation.set(recipe.shape==='cylinder'&&recipe.tilt?Math.PI/2:0,recipe.turn??0,recipe.shape==='cylinder'?0:recipe.tilt??0);
        partMatrix.scale.set(...recipe.size);partMatrix.updateMatrix();batch.setMatrixAt(batch.count++,partMatrix.matrix);
      }
      for(const batch of batches.values())batch.instanceMatrix.needsUpdate=true;
    }};
  });
  const effects=Array.from({length:8},()=>{
    const line=new Mesh(trace,lamp[0]),point=new Mesh(cap,lamp[0]);line.visible=point.visible=false;scene.add(line,point);return {line,point};
  });
  const center=new Object3D(),end=new Object3D(),up=new Object3D();up.position.y=1;
  let aspect=1,stopped=false,latest:ArenaState|undefined;
  function paint(arena:ArenaState){
    if(stopped||signal.aborted)return;
    latest=arena;
    actors[0]!.update(arena.player);actors[1]!.update(arena.bot);
    const position=actors[0]!.actor.position,opponent=actors[1]!.actor.position;
    center.position.copy(position).lerp(opponent,.48);
    const span=Math.max(9,position.distanceTo(opponent)*.55+3.1),tall=span/Math.min(aspect,1.4);
    camera.left=-tall*aspect;camera.right=tall*aspect;camera.top=tall;camera.bottom=-tall;
    camera.position.copy(center.position);camera.position.x+=6;camera.position.y+=27;camera.position.z+=19;
    camera.lookAt(center.position);camera.updateProjectionMatrix();
    effects.forEach(({line,point},i)=>{
      const pulse=arena.pulses[i];
      line.visible=!!pulse;point.visible=!!pulse?.hit;
      if(!pulse)return;
      const [x,z]=arenaWorldPoint(pulse.from.x,pulse.from.y),[u,v]=arenaWorldPoint(pulse.to.x,pulse.to.y);
      line.position.set((x+u)/2,.40,(z+v)/2);
      end.position.set(u-x,0,v-z);
      line.scale.y=Math.max(.001,end.position.length());
      line.quaternion.setFromUnitVectors(up.position,end.position.normalize());
      point.position.set(u,.40,v);line.material=point.material=lamp[pulse.team==='player'?0:1];
    });
    try{renderer.render(scene,camera);}catch(error){onError(error);}
  }
  repaint=()=>{if(latest)paint(latest);};
  const fit=()=>{
    const {width,height}=root.getBoundingClientRect();
    aspect=Math.max(.25,width/Math.max(1,height));renderer.resize(width,height);repaint();
  };
  const observer=new ResizeObserver(fit);observer.observe(root);fit();
  const dispose=()=>{
    if(stopped)return;
    stopped=true;signal.removeEventListener('abort',dispose);
    observer.disconnect();renderer.dispose();
    for(const actor of actors)for(const mesh of actor.batches.values())mesh.dispose();
    for(const item of [floorGeo,block,trace,arrow,cap,floorMark,lineGeo,...Object.values(stock)])item.dispose();
    for(const item of [floor,divider,armor,hazard,...lamp,...dark,linePaint,...Object.values(paints)])item.dispose();
  };
  signal.addEventListener('abort',dispose,{once:true});
  return {paint,dispose};
}
