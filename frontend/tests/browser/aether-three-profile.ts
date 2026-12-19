import { BoxGeometry, Mesh, MeshBasicMaterial, PerspectiveCamera, Scene } from 'three';
import { openAetherThreeRenderer } from '../../src/features/activities/clientThreeRenderer';

async function run(){
  const output=document.querySelector('#result')!,target=document.querySelector<HTMLElement>('#view')!;
  if(new URLSearchParams(location.search).has('isolation')){
    const {proveAetherThreeIsolation}=await import('./aether-three-isolation');
    output.textContent='PASS '+JSON.stringify(await proveAetherThreeIsolation());
    return;
  }
  const choice=new URLSearchParams(location.search).get('backend'),wanted=choice==='auto'?'auto':'webgl2';
  const enabled=new URLSearchParams(location.search).get('profile')!=='0';
  const view=await openAetherThreeRenderer(target,{backend:wanted,profile:enabled,maxPixelRatio:1.5});
  const world=new Scene(),camera=new PerspectiveCamera(50,640/360,.1,30);
  const geometry=new BoxGeometry(1,1,1),material=new MeshBasicMaterial({color:0xf29156});
  for(const x of [-.65,.65]){const block=new Mesh(geometry,material);block.position.x=x;world.add(block);}
  camera.position.set(0,0,4);camera.lookAt(0,0,0);
  try{
    view.resize(640,360,2);
    const notActive=!(enabled&&import.meta.env.DEV);
    if(notActive){
      view.render(world,camera);
      if(view.getProfileSnapshot()!==null)throw new Error('Production or unrequested profiler became active');
      output.textContent='PASS '+JSON.stringify({profiling:false,backend:view.backend});
      return;
    }
    const empty=view.getProfileSnapshot();
    if(!empty||empty.counters!==null||empty.renderCallWallTime.samples!==0)throw new Error('Expected an empty window before rendering');
    for(let i=0;i<55;i++){
      await new Promise(requestAnimationFrame);world.rotation.y=i*.008;view.render(world,camera);
    }
    await new Promise(resolve=>setTimeout(resolve,300));
    view.render(world,camera);
    const p=view.getProfileSnapshot();
    if(!p||p.renderCallWallTime.samples!==56||p.submitInterval.samples<43||p.ignoredIdleGaps<1)
      throw new Error('Timing and ignored idle did not match render submissions: '+JSON.stringify(p));
    if(p.drawingBuffer?.width!==960||p.drawingBuffer.height!==540)throw new Error('Incorrect physical buffer dimensions');
    // The pinned WebGPU renderer also submits one triangle for its output pass.
    // These are renderer-work counters, not scene-object-only statistics.
    const expected=p.backend==='webgpu'?[3,25,2]:[2,24,1];
    if(p.counters?.drawCalls!==expected[0]||p.counters?.triangles!==expected[1]||p.counters?.geometryObjects!==expected[2])
      throw new Error('Unexpected counts: '+JSON.stringify(p.counters));
    if((p.gpuFrameMs!==null&&(p.backend!=='webgl2'||!(p.gpuFrameMs>0)))||p.gpuMemoryBytes!==null||p.assetLoadMs!==null)
      throw new Error('Unsupported counters must be null; an available WebGL GPU duration must be positive');
    view.resize(800,450,1.25);
    const resized=view.getProfileSnapshot();
    if(resized?.renderCallWallTime.samples!==0||resized.drawingBuffer?.width!==1000)throw new Error('Resize samples mixed across surfaces');
    await new Promise(resolve=>setTimeout(resolve,150));
    output.textContent='PASS '+JSON.stringify({...p,requested:wanted});
  }finally{geometry.dispose();material.dispose();view.dispose();}
}
void run().catch((error:Error)=>{document.querySelector('#result')!.textContent='FAIL '+error.message;});
