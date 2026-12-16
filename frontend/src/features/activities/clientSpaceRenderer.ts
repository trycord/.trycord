import {
  AdditiveBlending, AmbientLight, BufferGeometry, Color, DataTexture, DoubleSide, Float32BufferAttribute, Group, InstancedMesh,
  LinearFilter, LinearMipmapLinearFilter, LineBasicMaterial, LineSegments, Mesh, MeshBasicMaterial, MeshStandardMaterial, Object3D,
  PerspectiveCamera, PointLight, Points, PointsMaterial, Raycaster, RingGeometry, Scene, SphereGeometry, SRGBColorSpace, Sprite, SpriteMaterial, Vector2, Vector3,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { openAetherThreeRenderer } from './clientThreeRenderer';
import { makeAndromedaShipPreview, type PreviewEffect } from './andromedaShipPreview';
import { makeAndromedaConstructionShip, makeAndromedaDepositBeacon, makeAndromedaOrbitalStation } from './andromedaOrbitalStation';

export type SpacePoint={x:number;y:number;z:number};
export type SpaceInk=readonly [number,number,number];
export type SpaceObject={
  id:string; at:SpacePoint; radius:number; color:SpaceInk; primary?:boolean;
  station?:'active'|'offline'|'building';
  utility?:'construction-ship'|'mining-deposit';
  tilt?:number; ring?:{inner:number;outer:number;color:SpaceInk};
  albedo?:()=>{width:number;height:number;rgba:Uint8Array};
};
export type SpaceLines=readonly {from:SpacePoint;to:SpacePoint}[];
export type SpaceScene={
  mode:'galaxy'|'stellar'; extent:number;
  objects:readonly SpaceObject[];
  links:SpaceLines; selected:string|null; dust?:readonly SpaceObject[];
  atmosphere?:{positions:Float32Array;colors:Float32Array};
};

const point=(p:SpacePoint)=>new Vector3(p.x,p.y,p.z);
const fitOffset=new Vector3(.38,.60,.71).normalize();

export async function mountClientSpaceRenderer(viewport:HTMLElement,{
  onPick,onUnavailable,signal,
}:{onPick:(id:string)=>void;onUnavailable:()=>void;signal:AbortSignal}){
  const window=viewport.ownerDocument.defaultView;
  if(!window)throw Error('Missing viewport window');
  let backendFailed=false, backendChanged=()=>{}, backendLost=()=>{backendFailed=true;};
  const renderer=await openAetherThreeRenderer(viewport,{
    signal,onBackendChange:()=>backendChanged(),onError:()=>backendLost(),
  });
  if(signal.aborted||backendFailed){
    renderer.dispose();
    signal.throwIfAborted();
    throw Error('Aether lost its available 3D rendering backend');
  }
  const document=viewport.ownerDocument,root=new Scene(),content=new Group();
  root.background=new Color('#070c18');root.add(content);
  const backdropGeometry=new BufferGeometry(),backdropPositions=new Float32Array(720*3);
  let seed=38127;
  const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)|0;return (seed>>>0)/4294967296;};
  for(let i=0;i<backdropPositions.length;i+=3){
    const y=2*random()-1,theta=random()*2*Math.PI,xz=Math.sqrt(1-y*y);
    backdropPositions.set([xz*Math.cos(theta),y,xz*Math.sin(theta)],i);
  }
  backdropGeometry.setAttribute('position',new Float32BufferAttribute(backdropPositions,3));
  const backdropMaterial=new PointsMaterial({color:'#3c5480',size:1.55,sizeAttenuation:false,depthWrite:false});
  const backdrop=new Points(backdropGeometry,backdropMaterial);backdrop.renderOrder=-2;root.add(backdrop);
  const atmosphere=new Points(new BufferGeometry(),new PointsMaterial({
    vertexColors:true,transparent:true,opacity:.46,blending:AdditiveBlending,
    depthWrite:false,size:2.1,sizeAttenuation:false,
  }));
  atmosphere.visible=false;atmosphere.renderOrder=-1; root.add(atmosphere);
  let attached:SpaceScene['atmosphere'];
  root.add(new AmbientLight('#d2dcfa',.64));
  const light=new PointLight('#fff1db',95,0,2);
  root.add(light);
  const camera=new PerspectiveCamera(43,1,.04,10000);
  const controls=new OrbitControls(camera,viewport);
  controls.enablePan=false;controls.enableDamping=false;
  controls.minPolarAngle=.12;controls.maxPolarAngle=Math.PI-.12;
  controls.enableZoom=true;
  const geometry=new SphereGeometry(1,36,24),starGeometry=new SphereGeometry(1,10,7);
  const ringPoint=(i:number)=>new Vector3(Math.cos(i*Math.PI/48),Math.sin(i*Math.PI/48),0);
  const ringPoints=Array.from({length:96},(_,i)=>[ringPoint(i),ringPoint(i+1)]).flat();
  const selectionGeometry=new BufferGeometry().setFromPoints(ringPoints);
  const selectionMaterial=new LineBasicMaterial({color:'#8fc4fd',transparent:true,opacity:.86});
  const selection=new LineSegments(selectionGeometry,selectionMaterial);
  selection.visible=false;root.add(selection);
  const haloSize=64,haloBytes=new Uint8Array(haloSize*haloSize*4);
  for(let y=0;y<haloSize;y++)for(let x=0;x<haloSize;x++){
    const r=Math.hypot((x+.5)/haloSize*2-1,(y+.5)/haloSize*2-1);
    const alpha=Math.round(145*Math.max(0,1-r)**2);
    haloBytes.set([255,255,255,alpha],4*(x+y*haloSize));
  }
  const haloTexture=new DataTexture(haloBytes,haloSize,haloSize);
  haloTexture.magFilter=LinearFilter;haloTexture.minFilter=LinearFilter;haloTexture.needsUpdate=true;
  const haloMaterial=new SpriteMaterial({map:haloTexture,transparent:true,depthWrite:false,opacity:.78});
  const halo=new Sprite(haloMaterial);halo.visible=false;root.add(halo);
  let pathGeometry=new BufferGeometry();
  const pathMaterial=new LineBasicMaterial({color:'#517fbd',transparent:true,opacity:.48});

  const galaxyMaterial=new MeshBasicMaterial({color:0xffffff});
  const dustMaterial=new MeshStandardMaterial({color:0xffffff,roughness:.97});
  let dust:InstancedMesh|undefined;
  const raycaster=new Raycaster(),cursor=new Vector2();
  const matrix=new Object3D(),materials:(MeshStandardMaterial|MeshBasicMaterial)[]=[],rings:RingGeometry[]=[], textures:DataTexture[]=[];
  const structures:{dispose():void}[]=[];
  let targets:Object3D[]=[];
  let data:SpaceScene|undefined,layoutSignature='',layoutExtent=0,frame=0,disposed=false,sized=false;
  let lastWidth=0,lastHeight=0,lastDpr=0,renderScale=1;
  let down:{id:number;x:number;y:number;cancelled:boolean}|undefined;
  let shipPreview: ReturnType<typeof makeAndromedaShipPreview> | undefined;
  let previewReturn:{eye:Vector3; target:Vector3; min:number; max:number; near:number; far:number}|undefined;
  function setShipPreview(enabled:boolean) {
    if (disposed || enabled===!!previewReturn || (enabled&&data?.mode!=='stellar')) return;
    if (enabled) {
      previewReturn={eye:camera.position.clone(),target:controls.target.clone(),
        min:controls.minDistance,max:controls.maxDistance,near:camera.near,far:camera.far};
      shipPreview??=makeAndromedaShipPreview();
      controls.minDistance=5;controls.maxDistance=70;
      camera.near=.04;camera.far=130;
      fit({x:0,y:0,z:0},7.4);
    } else if (previewReturn) {
      const prior=previewReturn;
      previewReturn=undefined;
      shipPreview?.stop();
      controls.minDistance=prior.min;controls.maxDistance=prior.max;
      camera.near=prior.near;camera.far=prior.far;
      controls.target.copy(prior.target);camera.position.copy(prior.eye);controls.update();
    }
    camera.updateProjectionMatrix();schedule();
  }
  const pointers=new Set<number>();
  const cameraMemory=new Map<SpaceScene['mode'],{eye:Vector3; target:Vector3}>();


  function fit(at:SpacePoint,extent:number) {
    const vertical=Math.tan(camera.fov*Math.PI/360);
    const distance=extent*1.12/(vertical*Math.min(1,camera.aspect));
    controls.target.copy(point(at));camera.position.copy(controls.target).addScaledVector(fitOffset,distance);
    controls.update();
  }
  function resize(){
    const b=viewport.getBoundingClientRect();
    if(!(b.width>0&&b.height>0))return false;
    const dpr=Math.min(window!.devicePixelRatio||1,2,1700/Math.max(b.width,b.height))*renderScale;
    if(lastWidth!==b.width||lastHeight!==b.height||lastDpr!==dpr){
      lastWidth=b.width;lastHeight=b.height;lastDpr=dpr;
      renderer.resize(b.width,b.height,dpr);
      camera.aspect=b.width/b.height;camera.updateProjectionMatrix();
    }
    if(!sized&&data&&!cameraMemory.has(data.mode)){fit({x:0,y:0,z:0},data.extent);}
    sized=true;
    return true;
  }
  function schedule(){
    if(frame||disposed||document.hidden||!data)return;
    frame=window!.requestAnimationFrame((time)=>{
      frame=0;if(!disposed&&!document.hidden&&resize()){
        try{
          selection.quaternion.copy(camera.quaternion);
          const preview=previewReturn?shipPreview:undefined;
          const animating=preview?.update(time);
          renderer.render(preview?.scene??root,camera);viewport.dataset.renderer=renderer.backend;
          if(animating)schedule();
        }
        catch{unavailable();}
      }
    });
  }
  const observer=typeof ResizeObserver==='function'?new ResizeObserver(schedule):undefined;
  observer?.observe(viewport);
  window.addEventListener('resize',schedule);document.addEventListener('visibilitychange',schedule);
  controls.addEventListener('change',schedule);

  function clearObjects(){
    for(const obj of targets)if(obj instanceof InstancedMesh)obj.dispose();
    dust?.dispose();dust=undefined;
    for(const m of materials.splice(0))m.dispose();
    for(const ring of rings.splice(0))ring.dispose();
    for(const tex of textures.splice(0))tex.dispose();
    for(const structure of structures.splice(0))structure.dispose();
    targets=[];content.clear();
  }
  function rebuild(next:SpaceScene){
    clearObjects();
    const positions=new Float32Array(next.links.length*6);
    next.links.forEach(({from,to},i)=>positions.set([from.x,from.y,from.z,to.x,to.y,to.z],i*6));
    pathGeometry.dispose();pathGeometry=new BufferGeometry();
    pathGeometry.setAttribute('position',new Float32BufferAttribute(positions,3));
    pathGeometry.computeBoundingSphere();
    pathMaterial.color.set(next.mode==='galaxy'?'#557db0':'#355374');
    content.add(new LineSegments(pathGeometry,pathMaterial));
    if(next.mode==='galaxy'){
      const stars=new InstancedMesh(starGeometry,galaxyMaterial,next.objects.length);
      next.objects.forEach((star,i)=>{
        matrix.position.copy(point(star.at));matrix.scale.setScalar(star.radius);matrix.updateMatrix();
        stars.setMatrixAt(i,matrix.matrix);stars.setColorAt(i,new Color(...star.color));
      });
      stars.computeBoundingSphere();targets.push(stars);content.add(stars);
    }else{
      for(const body of next.objects){
        if(body.station||body.utility){
          const structure=body.utility==='construction-ship'?makeAndromedaConstructionShip():
            body.utility==='mining-deposit'?makeAndromedaDepositBeacon():
            makeAndromedaOrbitalStation(body.station==='active',body.station==='building');
          structure.mesh.position.copy(point(body.at));
          structure.mesh.scale.setScalar(body.radius);
          structure.targets.forEach(target=>{target.userData.id=body.id;targets.push(target);});
          structures.push(structure);content.add(structure.mesh);
          continue;
        }
        const color=new Color(...body.color);
        let map:DataTexture|null=null;
        if(body.albedo){
          const surface=body.albedo();
          map=new DataTexture(surface.rgba,surface.width,surface.height);
          map.colorSpace=SRGBColorSpace;map.generateMipmaps=true;
          map.minFilter=LinearMipmapLinearFilter;map.magFilter=LinearFilter;map.needsUpdate=true;
          textures.push(map);
        }
        const material=new MeshStandardMaterial({color:map?0xffffff:color,map,roughness:.82,
          emissive:body.primary?color:0x000000,emissiveIntensity:body.primary?1.12:0});
        materials.push(material);
        const bodyMesh=new Mesh(geometry,material);
        bodyMesh.position.copy(point(body.at));bodyMesh.scale.setScalar(body.radius);
        bodyMesh.rotation.z=body.tilt??0;bodyMesh.userData.id=body.id;
        targets.push(bodyMesh);content.add(bodyMesh);
        if(body.ring){
          const ringGeometry=new RingGeometry(body.ring.inner,body.ring.outer,72);
          const ringMaterial=new MeshBasicMaterial({color:new Color(...body.ring.color),side:DoubleSide,transparent:true,opacity:.58});
          rings.push(ringGeometry);materials.push(ringMaterial);
          const ring=new Mesh(ringGeometry,ringMaterial);
          ring.position.copy(bodyMesh.position);ring.rotation.set(-Math.PI/2,0,body.tilt??0);
          content.add(ring);
        }
      }
      if(next.dust?.length){
        dust=new InstancedMesh(starGeometry,dustMaterial,next.dust.length);
        for(const [i,rock] of next.dust.entries()){
          matrix.position.copy(point(rock.at));matrix.scale.set(rock.radius,rock.radius*.68,rock.radius*.81);
          matrix.rotation.set(i*.53,i*.17,i*.72);matrix.updateMatrix();
          dust.setMatrixAt(i,matrix.matrix);dust.setColorAt(i,new Color(...rock.color));
        }
        dust.computeBoundingSphere();content.add(dust);
        matrix.rotation.set(0,0,0);
      }
    }
    light.visible=next.mode==='stellar';
    const primary=next.objects.find(obj=>obj.primary);
    halo.visible=!!primary;
    if(primary){
      light.position.copy(point(primary.at));
      halo.position.copy(light.position);halo.scale.setScalar(primary.radius*6.8);
      haloMaterial.color.setRGB(...primary.color);
    }
    backdrop.scale.setScalar(next.extent*21);
  }
  function setScene(next:SpaceScene){
    if(next.mode!=='stellar')setShipPreview(false);
    const signature=JSON.stringify([next.mode,next.objects,next.links,next.dust]);
    if(data?.mode!==next.mode){
      if(data)cameraMemory.set(data.mode,{eye:camera.position.clone(),target:controls.target.clone()});
      controls.minDistance=next.extent*(next.mode==='galaxy'?.13:.10);controls.maxDistance=next.extent*20;
      camera.near=next.extent*.001;camera.far=next.extent*26;camera.updateProjectionMatrix();
      const saved=cameraMemory.get(next.mode);
      if(saved&&next.mode==='galaxy'){camera.position.copy(saved.eye);controls.target.copy(saved.target);controls.update();}
      else fit({x:0,y:0,z:0},next.extent);
    }
    if(layoutSignature!==signature||layoutExtent!==next.extent){rebuild(next);layoutSignature=signature;layoutExtent=next.extent;}
    if(attached!==next.atmosphere){
      attached=next.atmosphere;atmosphere.visible=!!attached;
      atmosphere.geometry.dispose();
      atmosphere.geometry=new BufferGeometry();
      if(attached){
        atmosphere.geometry.setAttribute('position',new Float32BufferAttribute(attached.positions,3));
        atmosphere.geometry.setAttribute('color',new Float32BufferAttribute(attached.colors,3));
        atmosphere.geometry.computeBoundingSphere();
      }
    }
    data=next;
    const selected=next.objects.find(obj=>obj.id===next.selected);
    selection.visible=!!selected;
    if(selected){selection.position.copy(point(selected.at));selection.scale.setScalar(selected.radius*1.29);}
    schedule();
  }
  function press(event:PointerEvent){
    pointers.add(event.pointerId);
    if(pointers.size>1||event.button!==0){if(down)down.cancelled=true;return;}
    down={id:event.pointerId,x:event.clientX,y:event.clientY,cancelled:false};
  }
  function move(event:PointerEvent){
    if(down?.id===event.pointerId&&Math.hypot(event.clientX-down.x,event.clientY-down.y)>7)down.cancelled=true;
  }
  function release(event:PointerEvent){
    pointers.delete(event.pointerId);
    if(down?.id!==event.pointerId)return;
    const canPick=!down.cancelled&&event.type==='pointerup';
    down=undefined;
    if(!canPick||!data||previewReturn)return;
    const box=viewport.getBoundingClientRect();
    if(box.width===0||box.height===0)return;
    cursor.set(2*(event.clientX-box.left)/box.width-1,1-2*(event.clientY-box.top)/box.height);
    camera.updateMatrixWorld();root.updateMatrixWorld(true);
    raycaster.setFromCamera(cursor,camera);
    const hit=raycaster.intersectObjects(targets,false)[0];
    const id=typeof hit?.instanceId==='number'?data.objects[hit.instanceId]?.id:hit?.object.userData.id;
    if(typeof id==='string')onPick(id);
  }
  viewport.addEventListener('pointerdown',press);viewport.addEventListener('pointermove',move);
  viewport.addEventListener('pointerup',release);viewport.addEventListener('pointercancel',release);

  function stop(){
    if(disposed)return;disposed=true;
    window!.cancelAnimationFrame(frame);observer?.disconnect();
    viewport.removeAttribute('data-renderer');
    window!.removeEventListener('resize',schedule);document.removeEventListener('visibilitychange',schedule);
    controls.dispose();shipPreview?.dispose();clearObjects();
    pathGeometry.dispose();pathMaterial.dispose();galaxyMaterial.dispose();dustMaterial.dispose();
    backdropGeometry.dispose();backdropMaterial.dispose();atmosphere.geometry.dispose();atmosphere.material.dispose();haloTexture.dispose();haloMaterial.dispose();
    geometry.dispose();starGeometry.dispose();selectionGeometry.dispose();selectionMaterial.dispose();
    viewport.removeEventListener('pointerdown',press);viewport.removeEventListener('pointermove',move);
    viewport.removeEventListener('pointerup',release);viewport.removeEventListener('pointercancel',release);
    renderer.dispose();
  }
  function unavailable(){if(!disposed){stop();onUnavailable();}}
  backendChanged=schedule;backendLost=unavailable;
  return {setScene, setShipPreview, playShipEffect(effect:PreviewEffect){
    if(!previewReturn||!shipPreview||disposed)return;
    const reduced=window!.matchMedia?.('(prefers-reduced-motion: reduce)').matches??false;
    shipPreview.play(effect,window!.performance.now(),reduced);schedule();
  }, setRenderScale(scale:number){
    const value=Number.isFinite(scale)?Math.max(.5,Math.min(1,scale)):1;
    if(renderScale!==value){renderScale=value;schedule();}
  }, focus(id:string){
    if(previewReturn)return;
    const obj=data?.objects.find(item=>item.id===id);
    if(obj&&data)fit(obj.at,Math.max(obj.radius*3,data.extent*(data.mode==='stellar'?.038:.19)));
  }, orbit(direction:number){
    const offset=camera.position.clone().sub(controls.target);
    offset.applyAxisAngle(new Vector3(0,1,0),direction*.34);
    camera.position.copy(controls.target).add(offset);controls.update();schedule();
  }, zoom(factor:number){
    const offset=camera.position.clone().sub(controls.target);
    offset.setLength(Math.min(controls.maxDistance,Math.max(controls.minDistance,offset.length()*factor)));
    camera.position.copy(controls.target).add(offset);controls.update();schedule();
  }, reset(){
    if(data)fit({x:0,y:0,z:0},previewReturn?7.4:data.extent);
  }, dispose:stop};
}
