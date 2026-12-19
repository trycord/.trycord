import {
  AmbientLight, Box3, BoxGeometry, BufferGeometry, CanvasTexture, Color, CylinderGeometry, DirectionalLight, DoubleSide,
  EdgesGeometry, ExtrudeGeometry, Float32BufferAttribute, Fog, GridHelper, Group, InstancedMesh,
  LineBasicMaterial, LineSegments, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, Object3D,
  PerspectiveCamera, Plane, PlaneGeometry, Quaternion, RepeatWrapping, SRGBColorSpace, Raycaster, Scene, Shape, Vector2, Vector3,
  type Material,
} from 'three';
import {
  advanceScraplineConstruction,lookScraplineConstruction,scraplineDefaultControls,scraplineStartPose,turnScraplineConstruction,
  type ScraplineConstructionControls,type ScraplineConstructionPose,
} from './scraplineConstructionControls';
import { scraplineBasis,scraplineOrientationValid,SCRAPLINE_ROTATION_COUNT } from './scraplineOrientation';
import { rayScraplineConstruction,SCRAPLINE_BUILD_FLOOR } from './scraplineConstructionRay';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { createScraplineHangarArt, SCRAPLINE_DECK_FOG } from './scraplineHangarArt';
import { openAetherThreeRenderer } from './clientThreeRenderer';
import { mountScraplineDriveArena, scraplineChaseFrame, scraplineContactMap } from './scraplineDriveArena';
import { applyScraplineSurfaceMaterials } from './scraplineSurfaceLibrary';
import type { ScraplineLocalMatch } from './scraplineLocalMatch';
import { mountScraplinePulseVisuals } from './scraplinePulseVisuals';
import { SCRAPLINE_PAINTS } from './scraplinePaints';
import { planScraplineHalfGridPreview } from './scraplineGridPreview';
import {
  createScraplinePropulsionMeshes,scraplineThrusterPieces,scraplineWheelPieces,type ScraplinePropulsionShape,
} from './scraplinePropulsionMeshes';
import {
  createScraplineStructuralMeshes,scraplineStructuralPieces,type ScraplineStructuralShape,
} from './scraplineStructuralMeshes';
import { createScraplineDriveMotion,scraplineDriveTravel,scraplineTreadAt } from './scraplineTrackMotion';

export type WorkshopCell = { x: number; y: number; z: number };
export type ScraplineDrivePose = WorkshopCell & { yaw: number; pitch: number; roll: number };
export type WorkshopBlock = WorkshopCell & { kind: string; rotation: number; paint: number | string };
export type WorkshopNativeBlock = WorkshopBlock & {extent:1|2};
export type WorkshopFacePick={cell:WorkshopCell;normal:WorkshopCell;adjacent:WorkshopCell};
export type WorkshopPointer={button:number;shiftKey:boolean};
type Options = {
  signal?: AbortSignal; presentation?: boolean; skirmish?:boolean; driveArenaExtent?:number; driveTerrain?:'proving-ground'|'red-basin'; onError?(error: unknown): void;
  /** Local developer fixture only; not a player route. */
  benchmark?:{mode:'direct'|'hdr'};
  nativeGrid?:boolean;
  onFinePick?(hit:WorkshopFacePick,pointer:WorkshopPointer):void;
  onFineHover?(hit:WorkshopFacePick|null):void;
  firstPerson?:boolean; constructionPose?:ScraplineConstructionPose; controls?:ScraplineConstructionControls;
  onPointerLock?(locked:boolean):void; onCaptureError?():void; onHotbarWheel?(direction:number):void;
  onSelect?(cell: WorkshopCell,pointer?:WorkshopPointer): void;
  onFacePick?(pick:WorkshopFacePick,pointer?:WorkshopPointer):void;
  onHover?(cell:WorkshopCell|null,pick?:WorkshopFacePick):void;
};
type Geometry = 'plate' | 'cylinder' | 'tread' | 'aerofoil' | 'impeller' | ScraplinePropulsionShape | ScraplineStructuralShape;
type Finish = 'paint' | 'rail' | 'rubber' | 'blue' | 'amber' | 'pearl' | 'cyan' | 'accent' | 'ceramic' | 'gasket';
type V = readonly [number, number, number];
type Part = { shape: Geometry; finish: Finish; at: V; size: V; roll?: number; spin?:V; tread?:number };
const assemblyAxes=[[1,0,0],[0,1,0],[0,0,1]] as const;

const LIMIT = 1024;
const FLOOR_PAD = SCRAPLINE_BUILD_FLOOR;
const BASE_ANGLE = .72;
const BASE_PITCH = .61;
const EPS = .001;
const limit=(n:number,min:number,max:number)=>Math.max(min,Math.min(max,n));
const hull=(finish:Finish,at:V,size:V):Part=>({shape:'plate',finish,at,size});
const disc=(finish:Finish,at:V,size:V,roll=0):Part=>({shape:'cylinder',finish,at,size,roll});
const spin=(p:Part,about:V=p.at):Part=>({...p,spin:about});
const seam=(x:number,z:number)=>hull('rail',[x,.416,z],[.105,.075,.105]);

const authoredRecipes = {
  core:[
    hull('rail',[0,-.17,0],[.96,.63,.96]), hull('paint',[0,.215,0],[.91,.54,.91]),
    hull('rail',[0,.433,0],[.64,.064,.64]), disc('rubber',[0,.472,0],[.46,.049,.46]),
    disc('amber',[0,.493,0],[.29,.012,.29]),hull('amber',[0,.18,.466],[.35,.04,.05]),
    ...[-.37,.37].flatMap(x=>[-.35,.35].map(z=>seam(x,z))),
  ],
  cube:scraplineStructuralPieces.cube,
  wedge:scraplineStructuralPieces.wedge,
  corner:scraplineStructuralPieces.corner,
  beam:[
    hull('paint',[0,0,0],[.42,.49,.98]),hull('rail',[0,-.21,0],[.47,.10,.95]),
    hull('rail',[0,.21,0],[.50,.095,.95]),hull('rubber',[0,0,0],[.49,.21,.65]),
  ],
  wheel:scraplineWheelPieces,
  track:[
    {shape:'tread',finish:'rubber',at:[0,-.045,0],size:[.72,.87,.96]},
    hull('rail',[0,.22,0],[.88,.34,.92]),hull('paint',[0,.37,0],[.94,.18,.89]),
    ...[-1,1].flatMap(side=>[-.24,.24].flatMap(z=>[
      disc('paint',[side*.362,-.12,z],[.36,.026,.36],Math.PI/2),
      disc('rail',[side*.385,-.12,z],[.23,.025,.23],Math.PI/2),
      disc('amber',[side*.405,-.12,z],[.075,.012,.075],Math.PI/2),
      spin(hull('rail',[side*.410,-.02,z],[.024,.055,.041]),[side*.410,-.12,z]),
    ])),
    ...Array.from({length:12},(_,i):Part=>({...hull('rail',[0,0,0],[.73,.038,.105]),tread:i/12})),
  ],
  hover:[
    hull('rail',[0,.16,0],[.92,.56,.92]),hull('paint',[0,.40,0],[.82,.18,.82]),
    disc('rubber',[0,-.235,0],[.92,.24,.92]),disc('blue',[0,-.363,0],[.77,.047,.77]),
    disc('rail',[0,-.42,0],[.50,.09,.50]),hull('blue',[0,.08,.475],[.42,.043,.039]),
  ],
  wing:[
    {shape:'aerofoil',finish:'accent',at:[0,-.045,0],size:[.997,.39,.69]},
    {shape:'aerofoil',finish:'pearl',at:[0,-.017,.02],size:[.955,.58,.64]},
    hull('rail',[0,-.126,.027],[.30,.11,.41]),
  ],
  thruster:scraplineThrusterPieces,
  pulse:[
    hull('rail',[0,-.415,0],[.62,.17,.62]), disc('blue',[0,-.29,0],[.39,.075,.39]),
    hull('paint',[0,-.10,.01],[.55,.29,.62]),hull('rail',[0,-.115,.315],[.46,.22,.11]),
    ...[-.104,.104].map(x=>disc('blue',[x,-.114,.367],[.111,.025,.111])),
  ],
  battery:[
    hull('rail',[0,-.12,0],[.91,.71,.95]),hull('paint',[0,.17,0],[.94,.63,.93]),
    hull('rail',[0,.457,0],[.62,.077,.67]),
    ...[-.15,0,.15].map(x=>hull('blue',[x,.492,0],[.075,.012,.43])),
    hull('blue',[0,-.075,.473],[.31,.089,.028]),
  ],
  armor:scraplineStructuralPieces.armor,
} satisfies Record<string,Part[]>;
const recipes: Record<keyof typeof authoredRecipes,Part[]> = authoredRecipes;

const level=(y:number)=>y+.5+FLOOR_PAD;
const valid=(cell:WorkshopCell)=>Number.isInteger(cell.x)&&Number.isInteger(cell.y)&&Number.isInteger(cell.z)&&
  Math.abs(cell.x)<=32&&Math.abs(cell.z)<=32&&cell.y>=-16&&cell.y<=32;
const atCell=(x:number,y:number,z:number)=>x+':'+y+':'+z;
type WorkshopTile=WorkshopBlock & {kind:keyof typeof recipes;worldY:number;renderScale?:number};
const nativeValid=(p:WorkshopCell)=>[p.x,p.y,p.z].every(Number.isInteger)&&
  p.x>=-64&&p.x<=65&&p.y>=-32&&p.y<=65&&p.z>=-64&&p.z<=65;
const nativeTiles=(blocks:readonly WorkshopNativeBlock[]):WorkshopTile[]=>blocks.flatMap(block=>{
  if(!nativeValid(block)||!Object.hasOwn(recipes,block.kind)||!scraplineOrientationValid(block.rotation)||
    (block.extent!==1&&block.extent!==2))return [];
  const offset=(block.extent/2-1)*.5;
  return [{...block,kind:block.kind as keyof typeof recipes,x:block.x*.5+offset,y:block.y*.5+offset,
    z:block.z*.5+offset,worldY:level(block.y*.5+offset),renderScale:block.extent*.5}];
});
export function workshopLayout(blocks:readonly WorkshopBlock[]):WorkshopTile[] {
  const tiles:(WorkshopBlock & { kind: keyof typeof recipes })[]=[];
  const seen=new Set<string>();
  for (const b of blocks.slice(0,LIMIT)) {
    if (!b||!valid(b)||!Object.hasOwn(recipes,b.kind)||!scraplineOrientationValid(b.rotation))continue;
    const id=atCell(b.x,b.y,b.z);
    if(seen.has(id))continue;
    seen.add(id);tiles.push({...b,kind:b.kind as keyof typeof recipes});
  }
  return tiles.map(b=>({...b, worldY:level(b.y)}));
}

/** Render-only fittings. A positive-axis walk emits each occupied shared face once. */
export function scraplineAssemblyFittings(layout:ReturnType<typeof workshopLayout>){
  const occupied=new Set(layout.map(p=>atCell(p.x,p.y,p.z)));
  return layout.flatMap(p=>assemblyAxes.flatMap(([x,y,z],axis)=>
    occupied.has(atCell(p.x+x,p.y+y,p.z+z))
      ? [{x:p.x+x*.5,y:p.worldY+y*.5,z:p.z+z*.5,axis}] : [],
  ));
}

function surface(color:number, roughness:number, metalness:number, emissive=0){
  return new MeshStandardMaterial({color,roughness,metalness,emissive,emissiveIntensity:1.04});
}

export async function openScraplineWorkshopScene(root:HTMLElement, options:Options = {}) {
  const { signal,onError,onSelect,onFacePick,onHover,presentation=false,driveArenaExtent=24/.65 }=options;
  let repaint=()=>{};
  const nativeGrid=import.meta.env.DEV&&options.nativeGrid===true&&!options.skirmish&&!presentation;
  const benchmark=import.meta.env.DEV?options.benchmark:undefined;
  const reducedMotion=root.ownerDocument.defaultView?.matchMedia('(prefers-reduced-motion: reduce)').matches??false;
  const wantsBloom=!reducedMotion&&options.skirmish&&benchmark?.mode!=='direct';
  const wantsKeyShadows=options.skirmish&&options.driveTerrain==='red-basin';
  const renderer=await openAetherThreeRenderer(root,{
    backend:'webgl2',signal,maxPixelRatio:1.45,onError,onBackendChange:()=>repaint(),profile:!!benchmark,
    bloom:wantsBloom?{profile:'high',threshold:2.6,strength:.70,reducedMotion}:undefined,
    keyShadows:wantsKeyShadows?'medium':'off',
  });
  signal?.throwIfAborted();
  const scene=new Scene(), camera=new PerspectiveCamera(38,1,.05,280);
  scene.background=SCRAPLINE_DECK_FOG.clone();scene.fog=new Fog(SCRAPLINE_DECK_FOG.clone(),47,146);
  if(presentation)camera.filmOffset=-camera.getFilmWidth()*.143;
  scene.add(new AmbientLight(0xc8d7eb,1.35));
  const key=new DirectionalLight(0xffe6cd,3.8);key.position.set(6,10,7);
  const rim=new DirectionalLight(0x91c3ff,2.1);rim.position.set(-7,4,-8);
  scene.add(rim);
  let basinKey:Awaited<ReturnType<typeof renderer.mountKeyLight>>|undefined;
  if(wantsKeyShadows){
    try{
      basinKey=await renderer.mountKeyLight(scene,{direction:[6,10,7],center:[0,0,0],radius:31,
        color:0xffe6cd,intensity:3.8,update:'dynamic'});
    }catch(error){
      if(signal?.aborted)throw error;
      scene.add(key);
    }
  }else scene.add(key);
  const belt=new Shape();
  belt.moveTo(-.45,-.20);belt.lineTo(-.30,-.385);belt.lineTo(.30,-.385);belt.lineTo(.45,-.20);
  belt.lineTo(.45,.17);belt.lineTo(.31,.31);belt.lineTo(-.31,.31);belt.lineTo(-.45,.17);belt.closePath();
  const loop=new ExtrudeGeometry(belt,{depth:.91,steps:1,bevelEnabled:true,bevelThickness:.03,bevelSize:.02,bevelSegments:2});
  loop.translate(0,0,-.455);loop.rotateY(Math.PI/2);
  const localRotations=Array.from({length:SCRAPLINE_ROTATION_COUNT},(_,i)=>{
    const [r,u,f]=scraplineBasis(i).map(v=>new Vector3(v.x,v.y,v.z));
    return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(r!,u!,f!));
  });
  const aero=new Shape();
  aero.moveTo(-.48,-.22);aero.lineTo(-.40,-.44);aero.lineTo(.40,-.44);
  aero.lineTo(.48,-.22);aero.lineTo(.42,.36);aero.lineTo(.31,.44);
  aero.lineTo(-.31,.44);aero.lineTo(-.42,.36);aero.closePath();
  const aerofoil=new ExtrudeGeometry(aero,{depth:.112,bevelEnabled:true,bevelThickness:.018,bevelSize:.014,bevelSegments:2});
  aerofoil.translate(0,0,-.056);aerofoil.rotateX(-Math.PI/2);
  const blades:Shape[]=[];
  const hub=new Shape();hub.absarc(0,0,.14,0,Math.PI*2,false);blades.push(hub);
  for(let i=0;i<6;i++){
    const a=i*Math.PI/3,b=new Shape(),at=(r:number,t:number)=>[r*Math.cos(t+a),r*Math.sin(t+a)] as const;
    b.moveTo(...at(.11,-.11)); b.lineTo(...at(.36,-.59)); b.lineTo(...at(.48,-.37));
    b.lineTo(...at(.43,.11));b.lineTo(...at(.14,.28));b.closePath();blades.push(b);
  }
  const impeller=new ExtrudeGeometry(blades,{depth:.08,bevelEnabled:false,curveSegments:12});
  impeller.translate(0,0,-.04);
  const geometry:Record<Geometry,BufferGeometry>={
    plate:new RoundedBoxGeometry(1,1,1,2,.079),cylinder:new CylinderGeometry(.5,.5,1,20),tread:loop,aerofoil,impeller,...createScraplinePropulsionMeshes(),...createScraplineStructuralMeshes(),
  };
  const finishes:Record<Finish,MeshStandardMaterial>={
    paint:surface(0xffffff,.53,.26),rail:surface(0x707c89,.42,.55),rubber:surface(0x20272f,.91,.03),
    blue:surface(0x346789,.34,.34,0x153851),amber:surface(0xb96c46,.38,.35,0x582813),
    ceramic:surface(0xdce9ef,.36,.025),gasket:surface(0x1d2e3b,.64,.06),
    pearl:surface(0xe4f0f8,.28,.14),cyan:surface(0x2cabeb,.24,.14,0x1467c2),accent:surface(0xffffff,.26,.12),
  };
  const releaseSurfaceTextures=applyScraplineSurfaceMaterials(finishes);
  const metrics=[...Object.values(recipes)].reduce((acc, recipe)=>{
    const count=new Map<string,number>();
    for(const p of recipe){
      const id=p.shape+'/'+p.finish;
      count.set(id,(count.get(id)??0)+1);
      const old=acc.get(id);
      if(!old||count.get(id)!>old.max)acc.set(id,{part:p,max:count.get(id)!});
    }
    return acc;
  }, new Map<string,{part:Part;max:number}>());
  const fleet=new Group(),assembly=new Group();
  fleet.add(assembly);scene.add(fleet);
  function mountBatches(group:Group,redIndicator?:Material,capacity=LIMIT,override?:Material){
    const mounted=new Map<string,InstancedMesh>();
    for(const [id,{part,max}] of metrics){
      const mat=redIndicator&&(part.finish==='amber'||part.finish==='blue')?redIndicator:finishes[part.finish];
      const batch=new InstancedMesh(geometry[part.shape],override??mat,max*capacity);
      batch.count=0;batch.frustumCulled=false;
      batch.castShadow=!!wantsKeyShadows&&!override;batch.receiveShadow=!!wantsKeyShadows&&!override;
      mounted.set(id,batch);group.add(batch);
    }
    return mounted;
  }
  const batches=mountBatches(assembly),otherFleet=new Group(),otherAssembly=new Group();
  otherFleet.visible=false;otherAssembly.position.y=-level(0);otherFleet.add(otherAssembly);scene.add(otherFleet);
  const fittingGeom=new CylinderGeometry(.5,.5,1,8);
  const fittingMat=surface(0x596362,.49,.5);
  function mountFittings(root:Group){
    const fasteners=new InstancedMesh(fittingGeom,fittingMat,3*LIMIT);
    fasteners.frustumCulled=false;fasteners.count=0;root.add(fasteners);
    return fasteners;
  }
  const fittings=mountFittings(assembly);
  let rivalFittings:InstancedMesh|undefined;
  let otherBatches:Map<string,InstancedMesh>|undefined,otherReady=false;
  let otherPose:ScraplineDrivePose|null=null;
  const redIndicator=surface(0xb53950,.39,.39,0x6d2031);
  const redCoreMat=new LineBasicMaterial({color:0xf76f81});
  const redTint=new Color(0xa73548);
  const floor=new Group();scene.add(floor);
  const hangar=createScraplineHangarArt(geometry.plate);floor.add(hangar.group);
  const plane=new PlaneGeometry(230,230);
  const floorMat=surface(0x0d1d32,.88,.12),baseMat=surface(0x142644,.53,.27);
  const gridTile=document.createElement('canvas');gridTile.width=gridTile.height=64;
  const gridInk=gridTile.getContext('2d');
  if(gridInk){
    gridInk.clearRect(0,0,64,64);gridInk.strokeStyle='#559dc97b';gridInk.lineWidth=1.5;
    gridInk.beginPath();gridInk.moveTo(.75,64);gridInk.lineTo(.75,.75);gridInk.lineTo(64,.75);gridInk.stroke();
    gridInk.fillStyle='#91d2eeb8';gridInk.fillRect(0,0,4,4);
  }
  const gridTileMap=new CanvasTexture(gridTile);gridTileMap.wrapS=gridTileMap.wrapT=RepeatWrapping;
  gridTileMap.colorSpace=SRGBColorSpace;
  const deckGrid=new Mesh(new PlaneGeometry(1,1),new MeshBasicMaterial({map:gridTileMap,transparent:true,opacity:.76,depthWrite:false}));
  deckGrid.rotation.x=-Math.PI/2; floor.add(deckGrid);
  const floorMesh=new Mesh(plane,floorMat);
  floorMesh.rotation.x=-Math.PI/2;floorMesh.position.y=-.23;floor.add(floorMesh);
  const stage=new Mesh(geometry.plate,baseMat);floor.add(stage);
  const deckContactTexture=scraplineContactMap();
  const deckContact=new Mesh(new PlaneGeometry(1,1),new MeshBasicMaterial({
    map:deckContactTexture,transparent:true,opacity:.67,depthWrite:false,
  }));
  deckContact.rotation.x=-Math.PI/2;deckContact.position.y=.035;
  floor.add(deckContact);
  const stageBorder = new Mesh(geometry.plate, new MeshBasicMaterial({color:0x2cc8ff,toneMapped:false}));
  floor.add(stageBorder);
  let driveArena:ReturnType<typeof mountScraplineDriveArena>|undefined;
  const floorGrid=new GridHelper(65,65,0x375c86,0x263e60);
  floorGrid.visible=!presentation;
  floorGrid.material.transparent=true;floorGrid.material.opacity=.58;
  floorGrid.position.y=FLOOR_PAD + EPS;floor.add(floorGrid);
  const editGrid=new GridHelper(65,65,0x557c91,0x3b5767);
  editGrid.position.y=FLOOR_PAD+EPS;editGrid.visible=false;
  editGrid.material.transparent=true;editGrid.material.opacity=.55;scene.add(editGrid);
  // Four marks distinguish the workshop's forward direction from its axes.
  const forwardMark=new BufferGeometry();
  forwardMark.setAttribute('position',new Float32BufferAttribute([-1,.056,3,1,.056,3,0,.056,4,0,.056,3],3));
  const markMat=new LineBasicMaterial({color:0xb68c69});
  const marker=new LineSegments(forwardMark,markMat);floor.add(marker);
  const g=new BoxGeometry(1.026,1.026,1.026), wire=new EdgesGeometry(g);g.dispose();
  const wireMat=new LineBasicMaterial({color:0xffb781});
  const selected=new LineSegments(wire,wireMat);selected.visible=false;scene.add(selected);
  const ghostGroup=new Group();scene.add(ghostGroup);ghostGroup.visible=false;
  const ghostMat=new MeshStandardMaterial({
    color:0x93e2e8,emissive:0x156c74,transparent:true,opacity:.46,depthWrite:false,roughness:.48,
  });
  const ghostInk=new LineBasicMaterial({color:0x87e9e9,transparent:true,opacity:.85,depthWrite:false});
  const ghostWire=new LineSegments(wire,ghostInk);ghostGroup.add(ghostWire);
  const ghostBatches=mountBatches(ghostGroup,undefined,1,ghostMat);
  let ghost:WorkshopBlock|null=null;
  const otherOutline=new LineSegments(wire,redCoreMat);otherOutline.position.y=level(0);
  otherOutline.visible=false;
  otherAssembly.add(otherOutline);
  const gridPlane=new PlaneGeometry(65,65),layerPlateMat=new MeshBasicMaterial({
    color:0x61adc1,transparent:true,opacity:.025,depthWrite:false,side:DoubleSide,
  });
  const layerPlate=new Mesh(gridPlane,layerPlateMat);
  layerPlate.rotation.x=-Math.PI/2; layerPlate.visible=false;scene.add(layerPlate);
  let frame=0,live=true,firstFit=true, yaw=BASE_ANGLE,pitch=presentation ? .32 : BASE_PITCH,distance=14, zoomFactor=1, activeY=0;
  let tiles:ReturnType<typeof workshopLayout>=[],rivalTiles:ReturnType<typeof workshopLayout>=[];
  const nativeBatches=new Map<string,InstancedMesh>();
  let fineHitKey='';
  let pulseModelReady=false;
  const pulseVisuals=options.skirmish?mountScraplinePulseVisuals(scene,[fleet,otherFleet],invalidate,signal,()=>{
    pulseModelReady=true;root.dataset.pulseModel='pip-2';
    writeMeshes(batches,tiles);if(otherBatches)writeMeshes(otherBatches,rivalTiles,true);
  }):undefined;
  const target=new Vector3(0,1.3,0);
  let drive:ScraplineDrivePose|null=null, chosen:WorkshopCell|null=null;
  const dummy=new Object3D(), tint=new Color(), local=new Vector3();
  const raycaster=new Raycaster(),clickPlane=new Plane(new Vector3(0,1,0)),hit=new Vector3();
  const partBox=new Box3(),partHit=new Vector3(),positionScratch=new Vector3();
  let hoverKey='';
  let occupied=new Set<string>();
  const doc=root.ownerDocument, w=doc.defaultView!;
  let firstPerson=options.firstPerson===true, controls=options.controls??scraplineDefaultControls;
  const eye={...(options.constructionPose??scraplineStartPose)}, eyeDir=new Vector3();
  const keys=new Set<string>();
  let lastFrame=0,repeatAt=0,repeatCell='',heldPlace=false,capturedAt=0,firstRelativeEvent=false;
  // The Three adapter may have already disposed its canvas when the same
  // abort signal reaches the scene teardown. Never read a disposed renderer.
  const isLocked=()=>{
    const element=doc.pointerLockElement;
    return !!element&&root.contains(element);
  };

  function draw(now:number){
    frame=0;if(!live||signal?.aborted)return;
    if(drive){
      const frame=scraplineChaseFrame([drive.x,drive.y,drive.z],drive.yaw,distance,driveArenaExtent);
      camera.position.set(...frame.eye);camera.lookAt(...frame.target);
      driveArena?.setContact(0,drive.x,drive.z,Math.max(3,Math.min(24,distance*.36)));
      driveArena?.setContact(1,otherPose?.x??0,otherPose?.z??0,5,!!otherPose);
    }else if(firstPerson&&!presentation){
      if(isLocked()){
        advanceScraplineConstruction(eye,keys,lastFrame?(now-lastFrame)/1000:0,controls);
        lastFrame=now;
        if(heldPlace&&controls.repeat>0&&now>=repeatAt){
          repeatAt=now+1000/controls.repeat;
          const face=castConstruction();
          const id=face?atCell(face.adjacent.x,face.adjacent.y,face.adjacent.z):'';
          if(face&&id!==repeatCell&&(nativeGrid?nativeValid(face.adjacent):valid(face.adjacent))){
            repeatCell=id;pickConstruction(face,{button:0,shiftKey:false});
          }
        }
        const face=castConstruction();
        if(nativeGrid)notifyFineHover(face);
        else showHover(face??undefined,null);
        if(keys.size||heldPlace&&controls.repeat>0)invalidate();
      }else lastFrame=0;
      const look=lookScraplineConstruction(eye);
      camera.position.set(eye.x,eye.y,eye.z);
      eyeDir.set(look.x,look.y,look.z).add(camera.position);
      camera.lookAt(eyeDir);
    }else{
      const range=distance*zoomFactor*Math.max(1,.83/Math.max(.35,camera.aspect));
      camera.position.set(target.x+Math.sin(yaw)*range*Math.cos(pitch),
        target.y+Math.sin(pitch)*range,target.z+Math.cos(yaw)*range*Math.cos(pitch));
      camera.lookAt(target);
    }
    camera.updateMatrixWorld();
    if(!drive)hangar.frame(camera.position);
    try {
      renderer.render(scene,camera);
      if(options.skirmish){
        const mode=renderer.getBloomStatus().mode;
        if(root.dataset.renderPipeline!==mode)root.dataset.renderPipeline=mode;
        const shadow=basinKey?.getStatus().mode??'unshadowed';
        if(root.dataset.keyShadows!==shadow)root.dataset.keyShadows=shadow;
      }
    }catch(error){onError?.(error);}
  }
  function invalidate(){if(!frame&&live&&!signal?.aborted)frame=requestAnimationFrame(draw);}
  repaint=invalidate;
  function resize(){
    const {width,height}=root.getBoundingClientRect();
    renderer.resize(width,height);
    camera.aspect=Math.max(1,width)/Math.max(1,height);
    camera.updateProjectionMatrix();invalidate();
  }
  function fit(){
    if(!live)return;
    const axis=(k:'x'|'y'|'z')=>tiles.length
      ? [Math.min(...tiles.map(t=>t[k])),Math.max(...tiles.map(t=>t[k]))] as const : [-2,2] as const;
    const [a,b]=axis('x'),[c,d]=axis('y'),[e,f]=axis('z');
    target.set((a+b)/2,level((c+d)/2),(e+f)/2);
    const radius=.5*Math.hypot(b-a+1,d-c+1,f-e+1);
    distance=Math.max(7.7, radius*3.4);
    zoomFactor=1;
    invalidate();
  }
  function orient(a:number,b:number){
    if(!Number.isFinite(a)||!Number.isFinite(b))return;
    yaw=(yaw+a)%(2*Math.PI);pitch=limit(pitch+b,-.085,1.44);invalidate();
  }
  function zoom(delta:number){
    if(Number.isFinite(delta)){zoomFactor=limit(zoomFactor*Math.exp(limit(delta,-2,2)*.20),.4,2.6);invalidate();}
  }
  function adjustPlatform(){
    const y=tiles.length?Math.min(0,...tiles.map(t=>t.y)):0;
    floor.position.y=y;
    const a=tiles.length ? Math.min(-4,...tiles.map(t=>t.x)) : -4;
    const b=tiles.length ? Math.max(4,...tiles.map(t=>t.x)) : 4;
    const c=tiles.length ? Math.min(-4,...tiles.map(t=>t.z)) : -4;
    const d=tiles.length ? Math.max(4,...tiles.map(t=>t.z)) : 4;
    stage.position.set((a+b)/2,-.13,(c+d)/2);
    stage.scale.set(b-a+1.4,.31,d-c+1.4);
    stageBorder.position.set(stage.position.x,-.105,stage.position.z);
    stageBorder.scale.set(stage.scale.x+.21,.066,stage.scale.z+.21);
    deckGrid.position.set(stage.position.x,.032,stage.position.z);
    deckGrid.scale.set(stage.scale.x-.09,stage.scale.z-.09,1);
    gridTileMap.repeat.set(stage.scale.x-.09,stage.scale.z-.09);
    editGrid.visible=!drive&&!presentation&&!firstPerson&&activeY!==y;
    editGrid.position.y=activeY+FLOOR_PAD+EPS;
    layerPlate.visible=editGrid.visible;layerPlate.position.y=editGrid.position.y;
  }
  type MovingInstance={part:Part;tile:ReturnType<typeof workshopLayout>[number];batch:InstancedMesh;index:number};
  type RunningPart={instances:MovingInstance[];motion:ReturnType<typeof createScraplineDriveMotion>;side:number;sign:number};
  const running=new WeakMap<Map<string,InstancedMesh>,Map<string,RunningPart>>();
  let lastPlayerVisual:ScraplineDrivePose|null=null,lastRivalVisual:ScraplineDrivePose|null=null;
  const radius=new Vector3(),axle=new Vector3(1,0,0);
  function setMatrix({part:p,tile,batch,index}:MovingInstance,wheel=0,tread=0){
    const turn=localRotations[tile.rotation]!;
    let treadAngle=0;
    local.set(...p.at);
    if(p.spin){
      radius.set(...p.spin);
      local.sub(radius).applyAxisAngle(axle,wheel).add(radius);
    }
    if(p.tread!==undefined){
      const shoe=scraplineTreadAt(p.tread+tread);
      local.set(0,shoe.y,shoe.z);treadAngle=shoe.turn;
    }
    local.applyQuaternion(turn);
    const scale=tile.renderScale??1;
    dummy.position.set(tile.x+local.x*scale,tile.worldY+local.y*scale,tile.z+local.z*scale);
    dummy.quaternion.copy(turn);
    if(p.spin&&wheel)dummy.rotateX(wheel);
    if(p.roll)dummy.rotateZ(p.roll);
    if(treadAngle)dummy.rotateX(treadAngle);
    dummy.scale.set(...p.size).multiplyScalar(scale);dummy.updateMatrix();batch.setMatrixAt(index,dummy.matrix);
  }
  function writeMeshes(pack:Map<string,InstancedMesh>, layout:ReturnType<typeof workshopLayout>, red=false, uniform=false){
    for(const batch of pack.values())batch.count=0;
    const previous=running.get(pack),motion=new Map<string,RunningPart>();
    const liveModule=pulseModelReady&&!uniform?layout.find(tile=>tile.kind==='pulse'&&tile.rotation<4):undefined;
    for(const tile of layout) {
      if(tile===liveModule)continue;
      let state:RunningPart|undefined;
      const key=atCell(tile.x,tile.y,tile.z)+':'+tile.kind+':'+tile.rotation;
      const trackable=(tile.kind==='wheel'||tile.kind==='track')&&tile.rotation<4&&tile.rotation%2===0;
      if(!uniform&&trackable&&motion.size<96){
        const prior=previous?.get(key);
        state={instances:[],motion:prior?.motion??createScraplineDriveMotion(tile.kind as 'wheel'|'track'),
          side:tile.x,sign:tile.rotation===2?-1:1};
        motion.set(key,state);
      }
      const baseline=state?.motion.read();
      for(const p of recipes[tile.kind]){
        const batch=pack.get(p.shape+'/'+p.finish)!;
        const entry={part:p,tile,batch,index:batch.count++};
        setMatrix(entry,(baseline?.wheel??0)*2*Math.PI,baseline?.tread);
        if(state&&(p.spin||p.tread!==undefined))state.instances.push(entry);
        if(!uniform&&(p.finish==='paint'||p.finish==='accent')){
          const i=typeof tile.paint==='number'?tile.paint:Number(tile.paint);
          tint.setHex((SCRAPLINE_PAINTS[i]??SCRAPLINE_PAINTS[0]).color);
          if(red)tint.lerp(redTint,.72);
          batch.setColorAt(entry.index,tint);
        }
      }
    }
    if(!uniform)running.set(pack,motion);
    for(const batch of pack.values()){
      batch.instanceMatrix.needsUpdate=true;
      if(batch.instanceColor)batch.instanceColor.needsUpdate=true;
    }
  }
  function rollChassis(pack:Map<string,InstancedMesh>|undefined,before:ScraplineDrivePose|null,after:ScraplineDrivePose|null){
    if(!pack||!before||!after||doc.visibilityState==='hidden')return;
    const shift=scraplineDriveTravel(before,after),moving=running.get(pack);
    if(!shift||!moving||Math.abs(shift.advance)+Math.abs(shift.heading)<.000003)return;
    const dirty=new Set<InstancedMesh>();
    for(const part of moving.values()){
      const travel=(shift.advance-part.side*shift.heading)*part.sign;
      if(Math.abs(travel)<.000003)continue;
      const state=part.motion.advance(travel);
      for(const entry of part.instances){
        setMatrix(entry,state.wheel*2*Math.PI,state.tread);dirty.add(entry.batch);
      }
    }
    for(const batch of dirty)batch.instanceMatrix.needsUpdate=true;
  }
  function writeFittings(batch:InstancedMesh,layout:ReturnType<typeof workshopLayout>){
    batch.count=0;
    for(const joint of scraplineAssemblyFittings(layout)){
      dummy.position.set(joint.x,joint.y,joint.z);
      dummy.rotation.set(joint.axis===2?Math.PI/2:0,0,joint.axis===0?Math.PI/2:0);
      dummy.scale.set(.36,joint.axis===1?.67:.53,.36);
      dummy.updateMatrix();batch.setMatrixAt(batch.count++,dummy.matrix);
    }
    batch.instanceMatrix.needsUpdate=true;
  }
  function setBlueprint(blocks:readonly WorkshopBlock[]){
    if(!live)return;
    for(const batch of nativeBatches.values())batch.count=0;
    tiles=workshopLayout(blocks);
    occupied=new Set(tiles.map(p=>atCell(p.x,p.y,p.z)));
    adjustPlatform();writeMeshes(batches,tiles);writeFittings(fittings,tiles);
    const xs=tiles.map(t=>t.x),zs=tiles.map(t=>t.z);
    const loX=Math.min(0,...xs),hiX=Math.max(0,...xs),loZ=Math.min(0,...zs),hiZ=Math.max(0,...zs);
    deckContact.position.x=(loX+hiX)/2;deckContact.position.z=(loZ+hiZ)/2;
    deckContact.scale.set((hiX-loX+1)*1.45,(hiZ-loZ+1)*1.45,1);
    if(firstFit&&tiles.length){firstFit=false;fit();}else invalidate();
  }
  // Deliberately unavailable to live construction: its picker, history and
  // simulation all still use v1 cells. Keep this view a read-only comparison.
  function showHalfGridPreview(source:readonly WorkshopBlock[]){
    if(!import.meta.env.DEV||!live||drive||options.skirmish||onSelect||onFacePick)return null;
    const plan=planScraplineHalfGridPreview(source);
    if(!plan)return null;
    setBlueprint(plan.source);
    const cubes=plan.parts.filter(part=>part.mode==='subdivided-cube');
    if(!cubes.length)return {parts:plan.parts.length,structuralCubes:0};
    writeMeshes(batches,[]);writeFittings(fittings,[]);
    renderNativeLayout(nativeTiles(plan.parts.map(part=>({
      ...part.anchor,kind:part.kind,rotation:part.rotation,paint:part.paint,extent:part.extent,
    }))));
    invalidate();
    return {parts:plan.parts.length,structuralCubes:cubes.length};
  }
  /** The editable v2 fixture supplies exact cells from the shared occupancy model.
   * Neither stored v1 blueprints nor the coarse-grid simulation consume this path. */
  function setNativeGrid(parts:readonly WorkshopNativeBlock[],cells:readonly WorkshopCell[]){
    if(!live||!nativeGrid||parts.length>8192||cells.length>16384)return;
    tiles=nativeTiles(parts);
    occupied=new Set(cells.filter(nativeValid).map(p=>atCell(p.x,p.y,p.z)));
    adjustPlatform();renderNativeLayout(tiles);
    fineHitKey='!invalidated';
    invalidate();
  }
  function renderNativeLayout(layout:readonly WorkshopTile[]){
    const counts=new Map<string,number>();
    for(const tile of layout)for(const piece of recipes[tile.kind]){
      const key=piece.shape+'/'+piece.finish;counts.set(key,(counts.get(key)??0)+1);
    }
    for(const [key,count] of counts){
      const old=nativeBatches.get(key);
      if(old&&old.instanceMatrix.count>=count)continue;
      if(old){assembly.remove(old);old.dispose();}
      const piece=metrics.get(key)!.part;
      const batch=new InstancedMesh(geometry[piece.shape],finishes[piece.finish],2**Math.ceil(Math.log2(Math.max(32,count))));
      batch.frustumCulled=false;batch.count=0;assembly.add(batch);
      nativeBatches.set(key,batch);
    }
    writeMeshes(nativeBatches,[...layout]);
  }
  function setNativeGhost(block:WorkshopNativeBlock|null,ready=true){
    if(!live||!nativeGrid)return;
    const layout=block?nativeTiles([block]):[];
    const tile=layout[0];
    ghostGroup.visible=!!tile;
    if(tile){
      ghostMat.color.setHex(ready?0x99e2e8:0xff8093);
      ghostMat.emissive.setHex(ready?0x0d8290:0xa43851);
      ghostInk.color.setHex(ready?0x94f8ed:0xffa4af);
      ghostWire.position.set(tile.x,tile.worldY,tile.z);
      ghostWire.scale.setScalar(tile.renderScale??1);
    }
    writeMeshes(ghostBatches,layout,false,true);
    invalidate();
  }
  function poseValid(pose:ScraplineDrivePose) {
    return [pose.x,pose.y,pose.z,pose.yaw,pose.pitch,pose.roll].every(Number.isFinite);
  }
  function syncOpponent(){
    otherFleet.visible=!!drive&&!!otherPose&&otherReady;
    if(!otherPose)return;
    otherFleet.position.set(otherPose.x,otherPose.y,otherPose.z);
    otherFleet.rotation.set(otherPose.pitch,otherPose.yaw,otherPose.roll,'YXZ');
  }
  function setOpponentPose(pose:ScraplineDrivePose|null){
    if(!live||pose&&!poseValid(pose))return;
    if(pose){
      // A caller may reuse a mutable physics body, without binding render to it.
      if(otherPose)Object.assign(otherPose,pose);
      else otherPose={...pose};
    }else otherPose=null;
    rollChassis(otherBatches,lastRivalVisual,otherPose);lastRivalVisual=otherPose?{...otherPose}:null;
    syncOpponent();invalidate();
  }
  function setOpponent(blocks:readonly WorkshopBlock[]|null, pose?:ScraplineDrivePose){
    if(!live)return;
    const layout=blocks?workshopLayout(blocks):[];rivalTiles=layout;
    if(layout.length&&!otherBatches){otherBatches=mountBatches(otherAssembly,redIndicator);rivalFittings=mountFittings(otherAssembly);}
    if(otherBatches)writeMeshes(otherBatches,layout,true);
    if(rivalFittings)writeFittings(rivalFittings,layout);
    otherReady=layout.length>0;
    otherOutline.visible=layout.some(tile=>tile.kind==='core'&&tile.x===0&&tile.y===0&&tile.z===0);
    if(!blocks)setOpponentPose(null);
    else if(pose)setOpponentPose(pose);
    else {syncOpponent();invalidate();}
  }
  function setGhost(block:WorkshopBlock|null,ready=true){
    if(!live||presentation)return;
    const layout=block?workshopLayout([block]):[];
    ghost=layout.length?block:null;
    ghostGroup.visible=!drive&&!!ghost;
    if(ghost){
      ghostMat.color.setHex(ready?0x99e2e8:0xff8093);
      ghostMat.emissive.setHex(ready?0x0d8290:0xa43851);
      ghostInk.color.setHex(ready?0x94f8ed:0xffa4af);
      ghostWire.position.set(ghost.x,level(ghost.y),ghost.z);
    }
    writeMeshes(ghostBatches,layout,false,true);
    invalidate();
  }
  function pointerRay(clientX:number,clientY:number){
    const rect=root.getBoundingClientRect();
    if(!rect.width||!rect.height)return false;
    raycaster.setFromCamera(new Vector2((clientX-rect.x)/rect.width*2-1,1-(clientY-rect.y)/rect.height*2),camera);
    return true;
  }
  function planeCell(){
    clickPlane.constant=-(FLOOR_PAD+activeY);
    if(!raycaster.ray.intersectPlane(clickPlane,hit))return null;
    const cell={x:Math.round(hit.x),y:activeY,z:Math.round(hit.z)};
    return valid(cell)?cell:null;
  }
  function hitFace():WorkshopFacePick|undefined {
    // Select the lattice cell face, not the decorative grooves on the shell.
    // These are also the adjacency conventions used by the assembly model.
    let nearest=Infinity, result:WorkshopFacePick|undefined;
    for(const tile of tiles){
      const {x,y,z,worldY}=tile;
      partBox.min.set(x-.5,worldY-.5,z-.5);partBox.max.set(x+.5,worldY+.5,z+.5);
      if(!raycaster.ray.intersectBox(partBox,partHit))continue;
      const distance=raycaster.ray.origin.distanceToSquared(partHit);
      if(distance>=nearest)continue;
      nearest=distance;positionScratch.set(partHit.x-x,partHit.y-worldY,partHit.z-z);
      const axis=Math.abs(positionScratch.x)>=Math.abs(positionScratch.y)&&Math.abs(positionScratch.x)>=Math.abs(positionScratch.z)
        ?'x':Math.abs(positionScratch.y)>=Math.abs(positionScratch.z)?'y':'z';
      const normal={x:0,y:0,z:0};normal[axis]=Math.sign(positionScratch[axis]);
      result={cell:{x,y,z},normal,adjacent:{x:x+normal.x,y:y+normal.y,z:z+normal.z}};
    }
    return result;
  }
  function castConstruction(){
    const look=lookScraplineConstruction(eye);
    if(!nativeGrid)return rayScraplineConstruction(eye,look,occupied);
    const origin={x:eye.x*2+.5,y:(eye.y-FLOOR_PAD)*2+FLOOR_PAD,z:eye.z*2+.5};
    return rayScraplineConstruction(origin,look,occupied,30);
  }
  function pickConstruction(face:WorkshopFacePick,pointer:WorkshopPointer){
    if(nativeGrid)options.onFinePick?.(face,pointer);
    else onFacePick?.(face,pointer);
  }
  function notifyFineHover(face:WorkshopFacePick|null){
    const key=face?atCell(face.cell.x,face.cell.y,face.cell.z)+'/'+atCell(face.adjacent.x,face.adjacent.y,face.adjacent.z):'';
    if(key===fineHitKey)return;
    fineHitKey=key;options.onFineHover?.(face);
  }
  function showHover(face:WorkshopFacePick|undefined,fallback:WorkshopCell|null){
    const cell=face?.adjacent??fallback;
    const id=cell?atCell(cell.x,cell.y,cell.z)+(face?':'+atCell(face.cell.x,face.cell.y,face.cell.z):''):'';
    if(hoverKey!==id){hoverKey=id;onHover?.(cell,face);}
  }
  function hover(x:number,y:number){
    if(!onHover||drive||presentation||firstPerson||!pointerRay(x,y))return;
    const face=hitFace();showHover(face,face?null:planeCell());
  }
  function clearBuildKeys(){heldPlace=false;keys.clear();repeatCell='';lastFrame=0;}
  function releaseBuildLock(){
    clearBuildKeys();
    if(isLocked())doc.exitPointerLock();
    leave();invalidate();
  }
  function updateCapture(){
    clearBuildKeys();
    const locked=firstPerson&&isLocked();
    capturedAt=performance.now();firstRelativeEvent=locked;
    options.onPointerLock?.(locked);
    if(!locked)leave();
    invalidate();
  }
  function requestBuildLock(){
    if(!live||!firstPerson||drive||presentation||isLocked())return;
    try{
      const request=renderer.canvas.requestPointerLock();
      if(request)void request.catch(()=>options.onCaptureError?.());
    }catch{options.onCaptureError?.();}
  }
  function firstPersonDown(event:PointerEvent){
    if(event.button<0||event.button>2)return;
    event.preventDefault();
    if(!isLocked()){if(event.button===0)requestBuildLock();return;}
    const face=castConstruction();
    if(face&&(event.button!==0||(nativeGrid?nativeValid(face.adjacent):valid(face.adjacent)))){
      pickConstruction(face,{button:event.button,shiftKey:event.altKey});
      if(!event.altKey&&event.button===0){
        heldPlace=true;
        repeatCell=atCell(face.adjacent.x,face.adjacent.y,face.adjacent.z);
        repeatAt=performance.now()+Math.max(260,1000/Math.max(1,controls.repeat));
      }
    }else if(event.button===0&&!event.altKey){heldPlace=true;repeatCell='';repeatAt=performance.now()+260;}
    invalidate();
  }
  const mouseLook=(event:MouseEvent)=>{
    if(!firstPerson||!isLocked()||drive||presentation)return;
    const age=performance.now()-capturedAt;
    const starting=firstRelativeEvent;
    const movement=Math.hypot(event.movementX,event.movementY);
    if(movement>0)firstRelativeEvent=false;
    // Some browsers report their programmatic cursor recenter as a large
    // relative delta as ownership changes. Don't turn the camera on capture.
    if(age<85||movement>235||starting&&age<600&&movement>45)return;
    turnScraplineConstruction(eye,event.movementX,event.movementY,controls.sensitivity);invalidate();
  };
  const walkDown=(event:KeyboardEvent)=>{
    if(!firstPerson||!isLocked()||drive||presentation)return;
    if(event.code==='Escape'){releaseBuildLock();return;}
    if(Object.values(controls.keys).includes(event.code)){
      if(!(event.ctrlKey&&event.code!==controls.keys.fall))event.preventDefault();
      keys.add(event.code);invalidate();
    }
  };
  const walkUp=(event:KeyboardEvent)=>{if(keys.delete(event.code))invalidate();};
  const releaseButton=(event:PointerEvent)=>{if(event.button===0||event.type==='pointercancel')heldPlace=false;};
  const captureFailure=()=>{if(firstPerson&&!isLocked())options.onCaptureError?.();};
  function leave(){
    if(nativeGrid)notifyFineHover(null);
    if(hoverKey){hoverKey='';onHover?.(null);}
  }
  const observer=new ResizeObserver(resize);observer.observe(root);
  adjustPlatform();fit();resize();
  if(firstPerson){camera.fov=66;camera.updateProjectionMatrix();}

  let gesture:{id:number;x:number;y:number;originX:number;originY:number;drag:boolean;button:number}|undefined;
  const down=(event:PointerEvent)=>{
    if(drive||presentation||!event.isPrimary||!(event.target instanceof HTMLCanvasElement))return;
    if(firstPerson){firstPersonDown(event);return;}
    if((event.button!==0&&event.button!==2)||gesture)return;
    gesture={id:event.pointerId,x:event.clientX,y:event.clientY,originX:event.clientX,originY:event.clientY,drag:false,button:event.button};
    root.setPointerCapture?.(event.pointerId);
  };
  const move=(event:PointerEvent)=>{
    if(firstPerson)return;
    if(!gesture||gesture.id!==event.pointerId){hover(event.clientX,event.clientY);return;}
    const dx=event.clientX-gesture.x,dy=event.clientY-gesture.y;
    if(!gesture.drag && Math.hypot(event.clientX-gesture.originX,event.clientY-gesture.originY)<4)return;
    gesture.drag=true;gesture.x=event.clientX;gesture.y=event.clientY;
    leave();if(gesture.button!==0)return;
    orient(-dx*.009,dy*.007);
  };
  const upPointer=(event:PointerEvent)=>{
    if(gesture?.id!==event.pointerId)return;
    const clicked=!gesture.drag && event.type==='pointerup' && Math.hypot(event.clientX-gesture.originX,event.clientY-gesture.originY)<4;
    const pointer={button:gesture.button,shiftKey:event.shiftKey};
    gesture=undefined;
    if(!clicked||(!onSelect&&!onFacePick)||!pointerRay(event.clientX,event.clientY))return;
    const face=onFacePick?hitFace():undefined;
    if(face)onFacePick?.(face,pointer);
    else {const cell=planeCell();if(cell)onSelect?.(cell,pointer);}
  };
  const cancelMenu=(event:MouseEvent)=>{
    if(!drive&&!presentation&&(nativeGrid||onFacePick||onSelect)&&event.target instanceof HTMLCanvasElement)event.preventDefault();
  };
  const wheel=(event:WheelEvent)=>{
    if(drive||presentation||!(event.target instanceof HTMLCanvasElement))return;
    if(firstPerson){if(isLocked()){event.preventDefault();options.onHotbarWheel?.(Math.sign(event.deltaY));}return;}
    event.preventDefault();zoom(event.deltaY/180);
  };
  doc.addEventListener('pointerlockchange',updateCapture);doc.addEventListener('pointerlockerror',captureFailure);
  doc.addEventListener('mousemove',mouseLook);
  doc.addEventListener('keydown',walkDown,true);doc.addEventListener('keyup',walkUp,true);
  doc.addEventListener('pointerup',releaseButton,true);doc.addEventListener('pointercancel',releaseButton,true);
  w.addEventListener('blur',releaseBuildLock);
  root.addEventListener('contextmenu',cancelMenu);root.addEventListener('pointerleave',leave);
  root.addEventListener('pointerdown',down);root.addEventListener('pointermove',move);
  root.addEventListener('pointerup',upPointer);root.addEventListener('pointercancel',upPointer);
  root.addEventListener('lostpointercapture',upPointer);root.addEventListener('wheel',wheel,{passive:false});
  function dispose(){
    if(!live)return;
    live=false;signal?.removeEventListener('abort',dispose);
    if(frame)cancelAnimationFrame(frame);
    observer.disconnect();
    doc.removeEventListener('pointerlockchange',updateCapture);doc.removeEventListener('pointerlockerror',captureFailure);
    doc.removeEventListener('mousemove',mouseLook);
    doc.removeEventListener('keydown',walkDown,true);doc.removeEventListener('keyup',walkUp,true);
    doc.removeEventListener('pointerup',releaseButton,true);doc.removeEventListener('pointercancel',releaseButton,true);
    w.removeEventListener('blur',releaseBuildLock);
    if(isLocked())doc.exitPointerLock();
    root.removeEventListener('contextmenu',cancelMenu);root.removeEventListener('pointerleave',leave);
    root.removeEventListener('pointerdown',down);root.removeEventListener('pointermove',move);
    root.removeEventListener('pointerup',upPointer);root.removeEventListener('pointercancel',upPointer);
    root.removeEventListener('lostpointercapture',upPointer);root.removeEventListener('wheel',wheel);
    for(const batch of nativeBatches.values())batch.dispose();nativeBatches.clear();
    for(const batch of batches.values())batch.dispose();
    for(const batch of otherBatches?.values()??[])batch.dispose();
    for(const batch of ghostBatches.values())batch.dispose();
    hangar.dispose();pulseVisuals?.dispose();delete root.dataset.pulseModel;delete root.dataset.pulsePhase;
    releaseSurfaceTextures();
    fittings.dispose();rivalFittings?.dispose();fittingGeom.dispose();fittingMat.dispose();
    gridTileMap.dispose();deckGrid.geometry.dispose();deckGrid.material.dispose();
    deckContactTexture.dispose();deckContact.geometry.dispose();deckContact.material.dispose();
    for(const value of [...Object.values(geometry),plane,gridPlane,wire,forwardMark])value.dispose();
    for(const value of [...Object.values(finishes),floorMat,baseMat,wireMat,markMat,layerPlateMat,redIndicator,redCoreMat,stageBorder.material,ghostMat,ghostInk])value.dispose();
    floorGrid.dispose();editGrid.dispose();driveArena?.dispose();renderer.dispose();
  }
  signal?.addEventListener('abort',dispose,{once:true});
  return {
    setBlueprint,showHalfGridPreview,setNativeGrid,setNativeGhost,setOpponent,setOpponentPose,setGhost,requestBuildLock,releaseBuildLock,
    constructionPose(){return {...eye};},
    setControls(next:ScraplineConstructionControls){controls=next;clearBuildKeys();invalidate();},
    setFirstPerson(next:boolean){
      if(firstPerson===next)return;
      releaseBuildLock();firstPerson=next;
      camera.fov=next?66:38;camera.updateProjectionMatrix();selected.visible=!next&&!presentation&&!!chosen;
      adjustPlatform();leave();invalidate();
    },
    setLayer(y:number){if(live&&y!==activeY&&Number.isInteger(y)&&y>=-16&&y<=32){activeY=y;leave();adjustPlatform();invalidate();}},
    setSelected(cell:WorkshopCell|null){
      if(!live)return;
      chosen=cell&&valid(cell)?{...cell}:null;
      selected.visible=!drive&&!presentation&&!firstPerson&&!!chosen;
      if(chosen)selected.position.set(chosen.x,level(chosen.y),chosen.z);
      invalidate();
    },
    /** Pose position is the simulated core center in cell units; angles are radians. */
    setDrivePose(pose:ScraplineDrivePose|null){
      if(!live||nativeGrid||pose&&!poseValid(pose))return;
      const changedMode=!!pose!==!!drive;
      drive=pose?{...pose}:null;
      rollChassis(batches,lastPlayerVisual,drive);lastPlayerVisual=drive;
      assembly.position.y=drive?-level(0):0;
      if(drive){
        fleet.position.set(drive.x,drive.y,drive.z);
        fleet.rotation.set(drive.pitch,drive.yaw,drive.roll,'YXZ');
        gesture=undefined;
      }else{
        fleet.position.set(0,0,0);fleet.rotation.set(0,0,0);
      }
      if(drive&&!driveArena){driveArena=mountScraplineDriveArena(driveArenaExtent,{terrain:options.driveTerrain,scene,invalidate});scene.add(driveArena.group);}
      if(driveArena)driveArena.group.visible=!!drive;
      if(changedMode){
        camera.fov=drive?47:38;camera.updateProjectionMatrix();
        const sky=drive?0x687d83:SCRAPLINE_DECK_FOG.getHex();
        (scene.background as Color).setHex(sky);
        if(scene.fog instanceof Fog){
          scene.fog.color.setHex(sky);scene.fog.near=drive?43:47;scene.fog.far=drive?139:146;
        }
      }
      floor.visible=!drive;selected.visible=!drive&&!presentation&&!firstPerson&&!!chosen;
      ghostGroup.visible=!drive&&!presentation&&!!ghost;
      syncOpponent();
      if(changedMode)adjustPlatform();
      invalidate();
    },
    benchmarkSnapshot(){return benchmark?renderer.getProfileSnapshot():null;},
    benchmarkBloomStatus(){return benchmark?renderer.getBloomStatus():null;},
    benchmarkShadowStatus(){return benchmark?basinKey?.getStatus()??null:null;},
    setSkirmish(match:ScraplineLocalMatch,dtSeconds:number){
      if(!live||!drive||!pulseVisuals)return;
      const particles=pulseVisuals.sync(match,dtSeconds)>0?'active':'idle';
      if(root.dataset.pulseParticles!==particles)root.dataset.pulseParticles=particles;
      const bolt=match.shots.player,impact=match.pulses.player;
      const phase=bolt?(bolt.launchedAt===null?'charging':'travelling'):
        impact&&match.tick-impact.tick<14?'arrival':'idle';
      if(root.dataset.pulsePhase!==phase)root.dataset.pulsePhase=phase;
    },
    orbit:orient,zoom,fit,dispose,
  };
}

export type ScraplineWorkshopScene = Awaited<ReturnType<typeof openScraplineWorkshopScene>>;
