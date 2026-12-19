import { AmbientLight,Color,DirectionalLight,Fog,PerspectiveCamera,Scene } from 'three';
import { openAetherThreeRenderer } from '../../src/features/activities/clientThreeRenderer';
import { mountScraplineDriveArena } from '../../src/features/activities/scraplineDriveArena';
import { SCRAPLINE_CELL_METRES } from '../../src/features/activities/scraplineSimulation';
import {
  sampleScraplineProvingGround,
  SCRAPLINE_PROVING_GROUND_HALF_EXTENT_METRES,
} from '../../src/features/activities/scraplineProvingGround';

const stage=document.querySelector<HTMLElement>('#stage')!, state=document.querySelector<HTMLElement>('#state')!;
const buttons=document.querySelector<HTMLButtonElement>('#mode')!;
async function run(){
  const renderer=await openAetherThreeRenderer(stage,{backend:'webgl2'});
  const scene=new Scene();
  scene.background=new Color(0x688393);scene.fog=new Fog(0x8c999b,90,189);
  const sun=new DirectionalLight(0xffe6c6,3.55);sun.position.set(-11,6,-3.5);
  scene.add(sun,new AmbientLight(0xc8dced,1.3));
  const camera=new PerspectiveCamera(38,1,.05,285);
  camera.position.set(13,19,-49);camera.lookAt(-.8,1,7);
  const extent=SCRAPLINE_PROVING_GROUND_HALF_EXTENT_METRES/SCRAPLINE_CELL_METRES;
  let terrain=mountScraplineDriveArena(extent,{terrain:'proving-ground'}),isPractice=true;
  const draw=()=>{
    const {clientWidth:w,clientHeight:h}=stage;
    renderer.resize(w,h,1);camera.aspect=w/Math.max(1,h);camera.updateProjectionMatrix();renderer.render(scene,camera);
  };
  scene.add(terrain.group);
  draw();
  const max=sampleScraplineProvingGround(-12,6.5);
  if(max<1.6||sampleScraplineProvingGround(0,6.5)!==0)throw Error('Incorrect physical lane data');
  state.textContent='Ready · hill '+max.toFixed(2)+' m · flat acceleration lane · rough approach';
  buttons.onclick=()=>{
    terrain.dispose();isPractice=!isPractice;
    terrain=mountScraplineDriveArena(extent,isPractice?{terrain:'proving-ground'}:undefined);
    scene.add(terrain.group);draw();
    state.textContent=isPractice?'Ready · physical practice terrain':'Flat skirmish floor · no drive hills';
  };
  window.addEventListener('pagehide',()=>{terrain.dispose();renderer.dispose();},{once:true});
}
void run().catch(error=>{state.textContent='FAIL: '+String(error);});
