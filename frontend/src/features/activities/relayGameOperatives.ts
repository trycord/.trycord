import { ACESFilmicToneMapping, Color, DirectionalLight, FogExp2, HemisphereLight, PerspectiveCamera, Quaternion,
  Scene, Vector3, WebGLRenderer, type Bone, type Object3D } from 'three';
import { createClientRiggedAssets } from './clientRiggedAssets';
import type { SceneCamera } from './clientSceneTypes';
import { relayLimbBend, relayOperativeProjection, type RelayMatchOperative } from './relayOperativeProjection';
import { createRelayOperativeProbe } from './relayOperativeLighting';
import { neutralRelayPose } from './relayLocomotion';

const files={
  ember:new URL('./relayOperativeAssets/ember.glb',import.meta.url),
  frost:new URL('./relayOperativeAssets/frost.glb',import.meta.url),
};
type Faction=keyof typeof files;
type Limb={upper:Bone;lower:Bone;end:Bone;a:Vector3;b:Vector3;upperQ:Quaternion;lowerQ:Quaternion;rest:Vector3;endRootQ:Quaternion;endQ:Quaternion;handRay?:Vector3};
type SkeletonPose={arms:[Limb,Limb];legs:[Limb,Limb];pelvis:Bone;pelvisPosition:Vector3;head:Bone;headQ:Quaternion;headRootQ:Quaternion};

function discover(root:Object3D):SkeletonPose|null{
  const bone=(name:string)=>{
    const node=root.getObjectByName(name) as Bone|undefined;
    return node?.isBone?node:null;
  };
  root.updateMatrixWorld(true);
  function limb(side:string,a:string,b:string,c:string):Limb|null{
    const upper=bone(side+'_'+a),lower=bone(side+'_'+b),end=bone(side+'_'+c);
    if(!upper||!lower||!end||lower.parent!==upper||end.parent!==lower)return null;
    return {upper,lower,end,a:lower.position.clone(),b:end.position.clone(),upperQ:upper.quaternion.clone(),
      lowerQ:lower.quaternion.clone(),rest:root.worldToLocal(end.getWorldPosition(new Vector3())),
      endRootQ:root.getWorldQuaternion(new Quaternion()).invert().multiply(end.getWorldQuaternion(new Quaternion())),
      endQ:end.quaternion.clone(),handRay:c==='hand'?bone(side+'_digit3_1')?.position.clone():undefined};
  }
  const arms=[limb('l','upperArm','foreArm','hand'),limb('r','upperArm','foreArm','hand')] as const;
  const legs=[limb('l','upperLeg','shin','foot'),limb('r','upperLeg','shin','foot')] as const;
  const pelvis=bone('pelvis'),head=bone('head');
  if(!arms[0]||!arms[1]||!legs[0]||!legs[1]||!pelvis||!head)return null;
  return {arms:[arms[0],arms[1]],legs:[legs[0],legs[1]],pelvis,pelvisPosition:pelvis.position.clone(),head,headQ:head.quaternion.clone(),
    headRootQ:root.getWorldQuaternion(new Quaternion()).invert().multiply(head.getWorldQuaternion(new Quaternion()))};
}
const v1=new Vector3(),v2=new Vector3(),q=new Quaternion();
function aim(bone:Bone,rest:Quaternion,restDirection:Vector3,toward:Vector3){
  if(!bone.parent)return;
  v1.copy(restDirection).normalize().applyQuaternion(rest);
  v2.copy(toward);
  bone.parent.worldToLocal(v2).sub(bone.position).normalize();
  bone.quaternion.copy(q.setFromUnitVectors(v1,v2).multiply(rest));
  bone.updateWorldMatrix(false,true);
}

function limbPose(root:Object3D,limb:Limb,target:Vector3,pole:Vector3){
  limb.upper.quaternion.copy(limb.upperQ);
  limb.lower.quaternion.copy(limb.lowerQ);
  limb.upper.updateWorldMatrix(true,true);
  const origin=root.worldToLocal(limb.upper.getWorldPosition(new Vector3()));
  const solution=relayLimbBend(origin,target,pole,limb.a.length(),limb.b.length());
  if(!solution)return;
  const {bend,end}=solution;
  aim(limb.upper,limb.upperQ,limb.a,root.localToWorld(new Vector3(bend.x,bend.y,bend.z)));
  aim(limb.lower,limb.lowerQ,limb.b,root.localToWorld(new Vector3(end.x,end.y,end.z)));
}

const xAxis=new Vector3(1,0,0);
function orientFromRoot(node:Object3D,root:Object3D,rest:Quaternion,pitch=0){
  if(!node.parent)return;
  node.parent.getWorldQuaternion(q).invert();
  node.quaternion.copy(q).multiply(root.getWorldQuaternion(q));
  if(pitch)node.quaternion.multiply(q.setFromAxisAngle(xAxis,pitch));
  node.quaternion.multiply(rest);
}
function pose(root:Object3D,rig:SkeletonPose,actor:RelayMatchOperative){
  root.position.set(actor.x,actor.y,-actor.z);
  root.rotation.y=Math.PI-actor.yaw;
  const gait=actor.pose??neutralRelayPose;
  const pitch=Math.max(-.55,Math.min(.55,actor.pitch??0));
  rig.pelvis.position.copy(rig.pelvisPosition);
  // Blender's converted armature is identity at the mesh level. Move the
  // pelvis along world up in its local parent frame, rather than a bone axis.
  if(rig.pelvis.parent&&gait.crouch){
    root.updateMatrixWorld(true);
    const parent=rig.pelvis.parent;
    const origin=parent.localToWorld(rig.pelvisPosition.clone());
    origin.y-=gait.crouch;
    rig.pelvis.position.copy(parent.worldToLocal(origin));
  }
  rig.head.quaternion.copy(rig.headQ);
  root.updateMatrixWorld(true);
  for(const [i,leg] of rig.legs.entries()){
    const foot=i===0?gait.left:gait.right;
    const target=leg.rest.clone().add(new Vector3(-foot.x,foot.lift,foot.z));
    limbPose(root,leg,target,new Vector3(leg.rest.x*.2,0,1));
    // Keep planted soles steady, with only a small toe arc in swing.
    orientFromRoot(leg.end,root,leg.endRootQ,foot.lift*.46);
  }
  orientFromRoot(rig.head,root,rig.headRootQ,-pitch*.53);
  // Match equipment keeps its existing authoritative lens anchor. These
  // local wrist/palm guides are cosmetic and cannot change tags or hitboxes.
  for(const [i,arm] of rig.arms.entries()){
    const side=Math.sign(arm.rest.x)||1;
    const left=i===0;
    const target=new Vector3(left?-.055:-.16,1.15+pitch*(left?.39:.27)-gait.crouch,left?.42:.34);
    limbPose(root,arm,target,new Vector3(side*.91,-.52,.23));
    if(arm.handRay){
      const palm=target.clone().add(left?new Vector3(-.105,.039+pitch*.02,.13):new Vector3(-.045,.067+pitch*.02,.10));
      aim(arm.end,arm.endQ,arm.handRay,root.localToWorld(palm));
    }
  }
}

export function createRelayOperativePass(canvas:HTMLCanvasElement,context:WebGL2RenderingContext){
  const renderer=new WebGLRenderer({canvas,context,alpha:true,antialias:false});
  renderer.autoClear=false;
  renderer.toneMapping=ACESFilmicToneMapping;
  const scene=new Scene(),camera=new PerspectiveCamera();
  const probe=createRelayOperativeProbe();
  scene.environment=probe;
  scene.environmentIntensity=.85;
  scene.fog=new FogExp2('#48555b',.038);
  camera.rotation.order='YXZ';
  scene.add(new HemisphereLight('#dbebfd','#60564b',1.65));
  const key=new DirectionalLight('#fff0dc',2.4);key.position.set(-4,7,5);scene.add(key);
  const cool=new DirectionalLight('#b7d8f6',.72);cool.position.set(6,4,-3);scene.add(cool);
  const pool=createClientRiggedAssets(new URL('./',files.ember),{
    ember:{path:files.ember.pathname.split('/').pop()!,maxBytes:7*1024*1024},
    frost:{path:files.frost.pathname.split('/').pop()!,maxBytes:7*1024*1024},
  });
  type Slot={root?:Object3D;rig?:SkeletonPose};
  const slots:Record<Faction,Slot[]>={ember:[],frost:[]};
  let active=true;
  const drawn=new Set<string>();
  const haze=new Color();
  function slot(faction:Faction,index:number){
    const row=slots[faction];
    if(row[index])return row[index]!;
    const record:Slot={};row[index]=record;
    const lease=pool.acquire(faction);
    void lease.ready.then(asset=>{
      if(!active)return;
      const root=asset.scene;
      const rig=discover(root);
      if(!rig){lease.release();return;}
      root.visible=false;
      root.traverse(node=>{node.frustumCulled=false;});
      scene.add(root);
      record.root=root;record.rig=rig;
    }).catch(()=>{/* Keep the existing renderer for a rejected lease. */});
    return record;
  }
  return {
    prepare(actors:readonly RelayMatchOperative[]){
      drawn.clear();
      const next={ember:0,frost:0};
      for(const row of Object.values(slots))for(const record of row)if(record.root)record.root.visible=false;
      for(const actor of actors){
        const faction=actor.frost?'frost':'ember';
        const record=slot(faction,next[faction]++);
        if(record.root&&record.rig){
          record.root.visible=true;
          pose(record.root,record.rig,actor);
          drawn.add(actor.key);
        }
      }
      return drawn;
    },
    render(view:Omit<SceneCamera,'pitch'>&{pitch?:number},width:number,height:number,fog:string){
      if(!drawn.size)return;
      camera.position.set(view.player.x,view.player.y,-view.player.z);
      camera.rotation.set(view.pitch??0,-view.yaw,0,'YXZ');
      camera.projectionMatrix.fromArray(relayOperativeProjection(width,height));
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
      camera.updateMatrixWorld();
      (scene.fog as FogExp2).color.copy(haze.set(fog));
      renderer.resetState();
      renderer.setViewport(0,0,width,height);
      renderer.render(scene,camera);
      // Release Three's cached GL bindings before the level's first-person pass.
      renderer.resetState();
    },
    dispose(){
      active=false;pool.dispose();scene.clear();probe.dispose();renderer.dispose();
    },
  };
}

export type RelayOperativePass=ReturnType<typeof createRelayOperativePass>;
