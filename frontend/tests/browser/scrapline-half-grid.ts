import { inspectScraplineBlueprint, type ScraplinePart } from '../../src/features/activities/scraplineAssembly';
import { serializeScraplineFineWorkspace } from '../../src/features/activities/scraplineFineWorkspace';
import { scraplineNativeScout } from '../fixtures/scrapline-native-scout';
import { openScraplineWorkshopScene } from '../../src/features/activities/scraplineWorkshopScene';

const status=document.querySelector<HTMLElement>('#status')!;
const part=(kind:ScraplinePart['kind'],x:number,y:number,z:number,paint:number,rotation=0):ScraplinePart=>({kind,x,y,z,paint,rotation});
const chassis=[
  part('core',0,0,0,0),
  ...[-2,-1,0,1,2].flatMap(z=>[-1,0,1].filter(x=>x!==0||z!==0).map(x=>part('cube',x,0,z,0))),
  ...[-1,1].flatMap(x=>[-1,1].map(z=>part('wheel',2*x,0,z,2))),
  ...[-1,1].map(x=>part('wing',2*x,0,0,2)),
  ...[-1,1].map(x=>part('wedge',x,0,3,2)),
  part('wedge',0,0,3,2),part('thruster',0,0,-3,2),part('battery',0,1,-1,0),
  part('cube',0,1,0,2),part('pulse',0,1,1,2),
  ...[-1,1].flatMap(x=>[0,1].map(z=>part('cube',x,1,z,0))),
];
const position={x:4.7,y:3.85,z:6.8};
const pose={...position,yaw:Math.atan2(-position.x,-position.z),pitch:Math.atan2(position.y-1.0,Math.hypot(position.x,position.z))};
const controller=new AbortController();
const options={firstPerson:true,constructionPose:pose,signal:controller.signal};

async function showNativeScout(){
  const scout=scraplineNativeScout();
  document.querySelector('#legacy')!.closest('section')!.remove();
  document.querySelector<HTMLElement>('main')!.style.gridTemplateColumns='1fr';
  document.querySelector('#fine-heading')!.textContent='Kestrel · native 0.325 m scout';
  document.querySelector('#fine-count')!.textContent=scout.parts.length+' installed parts · designed directly on the half grid';
  const scoutEye={x:3.25,y:2.85,z:4.7};
  const scoutPose={...scoutEye,yaw:Math.atan2(-scoutEye.x,-scoutEye.z),
    pitch:Math.atan2(scoutEye.y-.72,Math.hypot(scoutEye.x,scoutEye.z))};
  const reviewer=await openScraplineWorkshopScene(document.querySelector<HTMLElement>('#fine')!,{
    ...options,nativeGrid:true,constructionPose:scoutPose,
  });
  reviewer.setNativeGrid(scout.parts.map(part=>({
    ...part.anchor,kind:part.kind,rotation:part.rotation,paint:part.paint,
    extent:part.layout==='fine'?1:2,
  })),scout.parts.flatMap(part=>scout.grid.cellsFor(part.id)??[]));
  status.textContent='Original native v2 construction fixture. No legacy subdivision or physics claim.';
  status.dataset.draft=serializeScraplineFineWorkspace(scout);
  status.dataset.ready='true';
}

async function compare(){
  if(!inspectScraplineBlueprint(chassis).connected)throw new Error('Review chassis must be deployable on its original grid');
  const [legacy,fine]=await Promise.all([
    openScraplineWorkshopScene(document.querySelector<HTMLElement>('#legacy')!,options),
    openScraplineWorkshopScene(document.querySelector<HTMLElement>('#fine')!,options),
  ]);
  legacy.setBlueprint(chassis);
  const proof=fine.showHalfGridPreview(chassis);
  if(!proof||proof.structuralCubes!==8*chassis.filter(part=>part.kind==='cube').length)throw new Error('Fine-grid comparison could not be validated');
  document.querySelector('#legacy-count')!.textContent=chassis.length+' installed parts';
  document.querySelector('#fine-count')!.textContent=proof.parts+' parts in preview · same wheels, wings, and overall dimensions';
  status.textContent='Same build, camera and lighting. Read-only comparison. No saved vehicle is modified.';
  status.dataset.ready='true';
  status.dataset.parts=JSON.stringify([chassis.length,proof.parts,proof.structuralCubes]);
}
window.addEventListener('pagehide',()=>controller.abort(),{once:true});
const proof=new URLSearchParams(location.search).has('scout')?showNativeScout:compare;
void proof().catch(error=>{controller.abort();status.textContent=error instanceof Error?error.message:'Comparison unavailable';status.dataset.failed='true';});
