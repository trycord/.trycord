import { AmbientLight, DirectionalLight, PerspectiveCamera, PropertyBinding, Scene, SkinnedMesh, WebGLRenderer } from 'three';
import { createClientRiggedAssets } from '../../src/features/activities/clientRiggedAssets';

export async function inspectRiggedPreview(){
  const glbs={
    body:{path:'Ember-Android.glb',maxBytes:800_000},
    hands:{path:'Frost-viewmodel.glb',maxBytes:2_000_000},
  };
  const requests:string[]=[];
  const dataPool=createClientRiggedAssets(new URL('/qa-models/',location.origin),glbs,
    (url,options)=>{requests.push(String(url));return fetch(url,options);});
  const first=dataPool.acquire('body'),second=dataPool.acquire('body'),handLease=dataPool.acquire('hands');
  const [runner,standing,hands]=await Promise.all([first.ready,second.ready,handLease.ready]);
  const boneName=PropertyBinding.sanitizeNodeName('shin.L');
  const limb=runner.scene.getObjectByName(boneName)!,standingLimb=standing.scene.getObjectByName(boneName)!;
  const handBone=(()=>{let selected;hands.scene.traverse(node=>{if(/middle.*02|middle.*2|index.*02|index.*2/i.test(node.name))selected=node;});return selected;})();
  if(!limb||!standingLimb||!handBone)throw new Error('Named joints missing');
  const boneRest=limb.quaternion.toArray(),handsRest=handBone.quaternion.toArray();
  const surface=new WebGLRenderer({antialias:false,preserveDrawingBuffer:true});
  surface.setSize(520,540);
  surface.setClearColor(0x18202d,1);
  document.body.appendChild(surface.domElement);
  const scene=new Scene(), camera=new PerspectiveCamera(38,520/540,.1,15);
  scene.add(new AmbientLight(0xffffff,1.2));
  const key=new DirectionalLight(0xffffff,3);key.position.set(1,4,3);scene.add(key);
  camera.position.set(2,1.48,2.8);camera.lookAt(0,.95,0);
  scene.add(runner.scene);
  const paint=()=>{surface.render(scene,camera);return surface.domElement.toDataURL();};
  const normal=paint();
  if(!runner.play('Walk')||!hands.play('Relaxed_Grip'))throw new Error('Expected real clips');
  for(let n=0;n<12;n++){runner.update(.035);hands.update(.035);}
  const bodyMoved=limb.quaternion.toArray().some((v,i)=>Math.abs(v-boneRest[i]!)>.001);
  const handMoved=handBone.quaternion.toArray().some((v,i)=>Math.abs(v-handsRest[i]!)>.001);
  const pose=paint();
  runner.scene.removeFromParent();scene.add(hands.scene);
  camera.position.set(.9,.65,1.2);camera.lookAt(0,.3,0);
  const grip=paint();
  let templateDisposals=0;
  let geometry;
  runner.scene.traverse(n=>{if(!geometry&&n instanceof SkinnedMesh)geometry=n.geometry;});
  if(!geometry)throw new Error('No weighted geometry');
  geometry.addEventListener('dispose',()=>templateDisposals++);
  first.release();
  const keptAlive=templateDisposals===0&&standingLimb.quaternion.toArray().every((value,i)=>value===boneRest[i]);
  second.release();
  const sharedDisposed=templateDisposals===1;
  handLease.release();
  dataPool.dispose();
  const noGeometryRetained=surface.info.memory.geometries===0;
  surface.dispose();
  surface.domElement.remove();
  return {requests,keptAlive,sharedDisposed,noGeometryRetained,
    bodyMoved,handMoved,
    normal,pose,grip};
}
