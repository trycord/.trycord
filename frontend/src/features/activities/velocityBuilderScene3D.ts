import {
  AmbientLight, BoxGeometry, BufferGeometry, Color, CylinderGeometry, DirectionalLight, DoubleSide,
  Float32BufferAttribute, Fog, Group, InstancedMesh, LineBasicMaterial, LineSegments,
  Mesh, MeshBasicMaterial, MeshStandardMaterial, Object3D, PerspectiveCamera, PlaneGeometry, Scene,
  type Material,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { openAetherThreeRenderer } from './clientThreeRenderer';
import { LAB_GRID, type ModuleKind } from './velocityModular';

const step = 1.1;
const pivot = (LAB_GRID - 1) / 2;
const startAngle = .64;
const startHeight = .66;
type BuildView = readonly (ModuleKind | null)[];
type MeshRecipe = {shape: Shape; paint: Paint; at: [number,number,number]; size: [number,number,number]; turn?: number; tilt?: number};
type Shape = 'shell'|'cylinder'|'box';
type Paint = 'steel'|'ceramic'|'warm'|'soot'|'wheel'|'alloy'|'cyan'|'amber'|'violet'|'violetGlow';
const box = (paint:Paint, at:MeshRecipe['at'], size:MeshRecipe['size']):MeshRecipe => ({shape:'shell', paint, at, size});
const ring = (paint:Paint, at:MeshRecipe['at'], size:MeshRecipe['size'], roll = false):MeshRecipe =>
  ({shape:'cylinder', paint, at, size, ...(roll ? {tilt:Math.PI/2} : {})});

export const velocityPartRecipes = {
  core:[
    box('soot',[0,.29,0],[1,.45,1]), box('ceramic',[0,.61,0],[.96,.28,.96]),
    box('steel',[0,.765,0],[.77,.075,.77]), box('warm',[0,.81,.02],[.64,.075,.58]),
    ring('soot',[0,.853,0],[.45,.055,.45]), ring('amber',[0,.884,0],[.325,.026,.325]),
    box('amber',[0,.52,-.493],[.43,.045,.045]),
    box('alloy',[-.414,.77,.31],[.045,.04,.11]), box('alloy',[.414,.77,.31],[.045,.04,.11]),
  ],
  frame:[
    box('steel',[0,.26,0],[.96,.415,.96]), box('ceramic',[0,.49,0],[.88,.18,.88]),
    box('soot',[0,.588,0],[.69,.035,.68]), box('alloy',[-.315,.608,0],[.10,.055,.71]),
    box('alloy',[.315,.608,0],[.10,.055,.71]), box('steel',[0,.617,-.19],[.48,.054,.09]),
    box('steel',[0,.617,.19],[.48,.054,.09]),
  ],
  wheel:[
    box('soot',[0,.49,0],[.66,.35,.64]), box('steel',[0,.73,0],[.77,.16,.66]),
    ring('wheel',[0,.36,0],[.68,.72,.68],true), ring('alloy',[0,.36,.374],[.48,.065,.48],true),
    ring('alloy',[0,.36,-.374],[.48,.065,.48],true),ring('warm',[0,.36,.417],[.235,.035,.235],true),
    ring('warm',[0,.36,-.417],[.235,.035,.235],true),
    ...Array.from({length:10},(_,i):MeshRecipe=>{
      const a=i/10*Math.PI*2;
      return {...box('wheel',[Math.sin(a)*.335, .36+Math.cos(a)*.335,0],[.105,.075,.69]),tilt:-a};
    }),
  ],
  hover:[
    box('steel',[0,.54,0],[.92,.37,.93]), ring('soot',[0,.35,0],[.93,.12,.93]),
    ring('cyan',[0,.29,0],[.80,.049,.80]), ring('alloy',[0,.257,0],[.54,.06,.54]),
    box('ceramic',[0,.75,0],[.77,.11,.73]), box('soot',[0,.817,0],[.53,.036,.52]),
    ...[-.16,0,.16].map(x=>box('cyan',[x,.840,0],[.075,.022,.38])),
  ],
  cell:[
    box('soot',[0,.35,0],[.84,.64,.98]), box('steel',[0,.46,0],[.90,.32,.88]),
    box('violet',[0,.65,0],[.76,.18,.76]), box('ceramic',[0,.707,-.39],[.84,.13,.16]),
    box('ceramic',[0,.707,.39],[.84,.13,.16]),
    ...[-.19,0,.19].map(x=>box('violetGlow',[x,.751,0],[.07,.043,.55])),
  ],
} satisfies Record<ModuleKind, MeshRecipe[]>;

export function velocityBuilderGarageLayout(build: BuildView) {
  const tiles = Array.from({length:LAB_GRID ** 2},(_,i)=>{
    const kind = build[i];
    return kind && Object.hasOwn(velocityPartRecipes,kind) ? [{kind,x:(i%LAB_GRID-pivot)*step,z:(Math.floor(i/LAB_GRID)-pivot)*step}] : [];
  }).flat();
  return { tiles, radius:Math.max(1.7,...tiles.map(tile=>Math.hypot(tile.x,tile.z)+.68)) };
}

function finish(color:number, roughness:number, metalness:number, glow?:number) {
  return new MeshStandardMaterial({color,roughness,metalness,...(glow ? {emissive:glow,emissiveIntensity:1.55}:{})});
}

export function createVelocityPartAssets(){
  const stock:Record<Shape,BufferGeometry> = {
    shell:new RoundedBoxGeometry(1,1,1,2,.075),
    cylinder:new CylinderGeometry(.5,.5,1,20),
    box:new BoxGeometry(1,1,1),
  };
  const paints:Record<Paint,Material> = {
    steel:finish(0x586776,.42,.55), ceramic:finish(0xabb9c5,.36,.25), warm:finish(0xac653e,.37,.42),
    soot:finish(0x1e2b38,.66,.12),wheel:finish(0x151b21,.88,.04),alloy:finish(0xb7c0c6,.32,.66),
    cyan:finish(0x28c5d9,.25,.16,0x0d788a),amber:finish(0xffa869,.29,.12,0xcf4010),
    violet:finish(0x785dc0,.33,.32), violetGlow:finish(0xc8abff,.25,.10,0x7032ca),
  };
  return {stock,paints};
}

export async function openVelocityBuilderScene3D(root:HTMLElement, signal:AbortSignal, onError?: (error:unknown)=>void) {
  let repaint = () => {};
  const renderer = await openAetherThreeRenderer(root,{
    backend:'webgl2', signal, maxPixelRatio:1.5, onError, onBackendChange:()=>repaint(),
  });
  const scene=new Scene(), camera=new PerspectiveCamera(35,1,.1,65);
  scene.background=new Color('#121923');
  scene.fog=new Fog('#121923',15,35);
  scene.add(new AmbientLight(0xc9d9ff,1.30));
  const key=new DirectionalLight(0xffe6d4,3.8);key.position.set(3.2,6,2.8);
  const rim=new DirectionalLight(0x99dcff,2.4);rim.position.set(-5,3,-4);
  const front=new DirectionalLight(0xffefd9,1.05);front.position.set(1,1.25,4);
  scene.add(key,rim,front);
  const {stock,paints}=createVelocityPartAssets();
  const ground=new Group();
  scene.add(ground);
  const floor=finish(0x273440,.80,.14),stage=finish(0x4a5967,.50,.40),trim=finish(0x2d515c,.67,.39);
  const strip=new MeshBasicMaterial({color:0x79aebe,side:DoubleSide});
  const gridPaint=new LineBasicMaterial({color:0x384f62,transparent:true,opacity:.85});
  const backupGeometries = [new PlaneGeometry(42,42),new BufferGeometry()];
  const plate=(g:BufferGeometry,material:Material,x:number,y:number,z:number,a=1,b=1,c=1)=>{
    const m=new Mesh(g,material);m.position.set(x,y,z);m.scale.set(a,b,c); ground.add(m);return m;
  };
  plate(backupGeometries[0]!,floor,0,-.27,0).rotation.x = -Math.PI/2;
  plate(stock.shell,stage,0,-.21,0,8.35,.53,8.35);
  plate(stock.shell,trim,0,-.064,0,7.99,.19,7.99);
  plate(stock.box,floor,0,.016,0,7.74,.083,7.74);
  const lines:number[]=[];
  for(let i=0;i<=LAB_GRID;i++){
    const t=(i-LAB_GRID/2)*step, edge=LAB_GRID/2*step;
    lines.push(t,.062,-edge,t,.062,edge,-edge,.062,t,edge,.062,t);
  }
  backupGeometries[1]!.setAttribute('position',new Float32BufferAttribute(lines,3));
  ground.add(new LineSegments(backupGeometries[1]!,gridPaint));
  for (const x of [-3.92,3.92]) for (const z of [-3.92,3.92]) {
    plate(stock.shell,strip,x,.057,z,.45,.026,.07);
    plate(stock.shell,strip,x,.057,z,.07,.026,.45);
  }
  const maxCounts=new Map<string,number>(), codes=new Map<string,MeshRecipe>();
  for (const list of Object.values(velocityPartRecipes)) {
    const perModule=new Map<string,number>();
    for(const part of list){
      const code=part.shape+'-'+part.paint;codes.set(code,part);
      perModule.set(code,(perModule.get(code)??0)+1);
    }
    for(const [code,count] of perModule)maxCounts.set(code,Math.max(maxCounts.get(code)??0,count));
  }
  const packs=new Map<string,InstancedMesh>(), dummy=new Object3D();
  for(const [code,part] of codes){
    // Every shape/material pair is one draw call; capacity covers a full grid.
    const instances = new InstancedMesh(stock[part.shape],paints[part.paint],LAB_GRID ** 2 * maxCounts.get(code)!);
    instances.count=0; instances.frustumCulled=false; packs.set(code,instances); scene.add(instances);
  }
  // Two potential neighbors per tile. The bridges follow the same board
  // positions as the rendered tiles; modules stay individually readable.
  const bridges=new InstancedMesh(stock.shell,paints.alloy,LAB_GRID**2*2);
  bridges.count=0;bridges.frustumCulled=false;scene.add(bridges);
  let angle=startAngle, width=1,height=1,radius=1.7,stopped=false,frame=0;
  const draw=()=>{
    frame=0;if(stopped||signal.aborted)return;
    const dist=Math.max(6.7,radius*3.3) * Math.max(1,.95/Math.max(.35,camera.aspect));
    camera.position.set(Math.sin(angle)*dist*Math.cos(startHeight),dist*Math.sin(startHeight),Math.cos(angle)*dist*Math.cos(startHeight));
    camera.lookAt(0,.39,0);
    try { renderer.render(scene,camera); }
    catch(error) { onError?.(error); }
  };
  const invalidate=()=>{if(!frame&&!stopped&&!signal.aborted)frame=requestAnimationFrame(draw);};
  repaint=invalidate;
  const fit=()=>{
    const rect=root.getBoundingClientRect();
    width=Math.max(1,rect.width);height=Math.max(1,rect.height);
    renderer.resize(width,height);camera.aspect=width/height;camera.updateProjectionMatrix();invalidate();
  };
  const observer=new ResizeObserver(fit);observer.observe(root);fit();
  const dispose=()=>{
    if(stopped)return;
    stopped=true;signal.removeEventListener('abort',dispose);
    if(frame)cancelAnimationFrame(frame);
    observer.disconnect();
    for(const batch of packs.values())batch.dispose();
    bridges.dispose();
    for(const item of [...Object.values(stock),...backupGeometries])item.dispose();
    for(const item of [...Object.values(paints),floor,stage,trim,strip,gridPaint])item.dispose();
    renderer.dispose();
  };
  signal.addEventListener('abort',dispose,{once:true});
  return {
    setBuild(grid:BuildView){
      if(stopped)return;
      const assembly=velocityBuilderGarageLayout(grid);radius=assembly.radius;
      for(const batch of packs.values())batch.count=0;
      for(const {kind,x,z} of assembly.tiles) for(const part of velocityPartRecipes[kind]){
        const batch=packs.get(part.shape+'-'+part.paint)!;
        dummy.position.set(x+part.at[0],.07+part.at[1],z+part.at[2]);
        dummy.rotation.set(0,part.turn??0,part.tilt??0);
        if(part.shape==='cylinder'&&part.tilt)dummy.rotation.set(Math.PI/2,0,0);
        dummy.scale.set(...part.size);dummy.updateMatrix();
        batch.setMatrixAt(batch.count++,dummy.matrix);
      }
      bridges.count=0;
      for(let i=0;i<LAB_GRID**2;i++){
        if(!grid[i]||!Object.hasOwn(velocityPartRecipes,grid[i]!))continue;
        const x=(i%LAB_GRID-pivot)*step,z=(Math.floor(i/LAB_GRID)-pivot)*step;
        function link(horizontal:boolean){
          dummy.position.set(x+(horizontal?step/2:0),.40,z+(horizontal?0:step/2));
          dummy.rotation.set(0,horizontal?0:Math.PI/2,0);
          dummy.scale.set(.55,.14,.31);dummy.updateMatrix();
          bridges.setMatrixAt(bridges.count++,dummy.matrix);
        }
        if(i%LAB_GRID<LAB_GRID-1&&grid[i+1])link(true);
        if(i+LAB_GRID<LAB_GRID**2&&grid[i+LAB_GRID])link(false);
      }
      bridges.instanceMatrix.needsUpdate=true;
      for(const batch of packs.values())batch.instanceMatrix.needsUpdate=true;
      invalidate();
    },
    orbit(radians:number){if(Number.isFinite(radians)){angle=(angle+radians)%(Math.PI*2);invalidate();}},
    resetOrbit(){angle=startAngle;invalidate();},dispose,
  };
}
