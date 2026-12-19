import {Color,PerspectiveCamera,Scene} from 'three';
import {openAetherThreeRenderer,type AetherThreeRenderer} from '../../src/features/activities/clientThreeRenderer';

function observe(view:AetherThreeRenderer,world:Scene,camera:PerspectiveCamera){
  const gl=view.canvas.getContext('webgl2');
  if(!gl)throw new Error('Expected real WebGL2');
  view.render(world,camera);
  const rgba=new Uint8Array(4);
  gl.readPixels(Math.floor(gl.drawingBufferWidth/2),Math.floor(gl.drawingBufferHeight/2),1,1,gl.RGBA,gl.UNSIGNED_BYTE,rgba);
  if(gl.getError()!==gl.NO_ERROR)throw new Error('Readback failed');
  return {width:gl.drawingBufferWidth,height:gl.drawingBufferHeight,rgba:Array.from(rgba)};
}

export async function proveAetherThreeIsolation(){
  const firstHost=document.createElement('div'),secondHost=document.createElement('div');
  document.body.append(firstHost,secondHost);
  const abort=new AbortController();
  let resolveRecovery:()=>void=()=>{};
  const recovered=new Promise<void>(resolve=>{resolveRecovery=resolve;});
  let first:AetherThreeRenderer|undefined,second:AetherThreeRenderer|undefined,timeout:number|undefined;
  const checks=()=>{
    if(!first||!second)throw new Error('Both Activity contexts are required');
    if(firstHost.children.length!==1||secondHost.children.length!==1)throw new Error('Canvas ownership changed');
    const left=observe(first,leftWorld,camera),right=observe(second,rightWorld,camera);
    if(!(left.rgba[0]!>left.rgba[2]!+120&&right.rgba[2]!>right.rgba[0]!+120))throw new Error('Scene changed across hosts');
    return {left,right};
  };
  const camera=new PerspectiveCamera(),leftWorld=new Scene(),rightWorld=new Scene();
  leftWorld.background=new Color('#de2309');rightWorld.background=new Color('#153df2');
  try{
    first=await openAetherThreeRenderer(firstHost,{backend:'webgl2',signal:abort.signal,profile:true,onBackendChange:resolveRecovery});
    second=await openAetherThreeRenderer(secondHost,{backend:'webgl2'});
    first.resize(320,180,1.5);second.resize(268,208,1);
    const before=checks(),firstCanvas=first.canvas,secondCanvas=second.canvas;
    if(before.left.width!==480||before.left.height!==270||before.right.width!==268||before.right.height!==208)
      throw new Error('Physical dimensions not independent');
    if(first.getProfileSnapshot()?.renderCallWallTime.samples!==1||second.getProfileSnapshot()!==null)
      throw new Error('Opt-in state leaked to another viewport');
    const loss=first.canvas.getContext('webgl2')?.getExtension('WEBGL_lose_context');
    if(!loss)throw new Error('Context-loss fixture needs WEBGL_lose_context');
    loss.loseContext();
    first.resize(300,225,1.25);
    await Promise.race([recovered,new Promise<void>((_,reject)=>{
      timeout=window.setTimeout(()=>reject(new Error('Context not replaced')),5000);
    })]);
    if(first.canvas===firstCanvas||second.canvas!==secondCanvas)throw new Error('Recovery touched the other viewport');
    if(first.getProfileSnapshot()?.renderCallWallTime.samples!==0)throw new Error('Lost renderer retained old timing');
    const replacement=checks();
    if(replacement.left.width!==375||replacement.left.height!==281||replacement.right.width!==268)
      throw new Error('Recovery applied dimensions across hosts');
    abort.abort();
    if(firstHost.children.length||first.getProfileSnapshot()!==null||secondHost.children.length!==1)
      throw new Error('Closing one viewport unmounted another');
    const running=observe(second,rightWorld,camera);
    if(running.rgba[2]!==before.right.rgba[2]||running.width!==before.right.width)
      throw new Error('Other viewport stopped drawing after disposal');
    return {backend:'webgl2',before,replacement,remaining:running,firstReleased:true};
  }finally{
    if(timeout!==undefined)window.clearTimeout(timeout);
    abort.abort();first?.dispose();second?.dispose();
    firstHost.remove();secondHost.remove();
  }
}
