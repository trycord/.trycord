import { openScraplineWorkshopScene, type WorkshopBlock } from '../../src/features/activities/scraplineWorkshopScene';

const assembly: WorkshopBlock[]=[
  {x:0,y:0,z:0,kind:'core',rotation:0,paint:0},
  {x:0,y:0,z:1,kind:'armor',rotation:0,paint:6},
  {x:0,y:0,z:2,kind:'wedge',rotation:0,paint:1},
  {x:1,y:0,z:0,kind:'cube',rotation:0,paint:1}, {x:-1,y:0,z:0,kind:'cube',rotation:0,paint:1},
  {x:1,y:0,z:1,kind:'armor',rotation:0,paint:0}, {x:-1,y:0,z:1,kind:'armor',rotation:0,paint:0},
  {x:1,y:0,z:-1,kind:'hover',rotation:0,paint:2}, {x:-1,y:0,z:-1,kind:'hover',rotation:0,paint:2},
  ...[-2,2].flatMap(x=>[-1,1].map(z=>({x,y:0,z,kind:'beam',rotation:1,paint:6}))),
  {x:2,y:-1,z:1,kind:'wheel',rotation:0,paint:1}, {x:-2,y:-1,z:1,kind:'wheel',rotation:0,paint:1},
  {x:2,y:-1,z:-1,kind:'wheel',rotation:0,paint:1}, {x:-2,y:-1,z:-1,kind:'wheel',rotation:0,paint:1},
  {x:1,y:1,z:0,kind:'beam',rotation:1,paint:0}, {x:-1,y:1,z:0,kind:'beam',rotation:1,paint:0},
  {x:0,y:1,z:0,kind:'battery',rotation:0,paint:2},
  {x:0,y:2,z:0,kind:'armor',rotation:0,paint:6},
];
const surface=document.querySelector<HTMLElement>('#surface')!, state=document.querySelector<HTMLElement>('#state')!;
const edit=document.querySelector<HTMLButtonElement>('#edit')!;
const drive=document.querySelector<HTMLButtonElement>('#drive')!;
const opponent=document.querySelector<HTMLButtonElement>('#opponent')!;
let edits=0,selections=0;
edit.onclick=()=>{state.dataset.edits=String(++edits);};
if(new URLSearchParams(location.search).has('disable-webgl')){
  const old=HTMLCanvasElement.prototype.getContext;
  // This fixture disables the WebGL context, not DOM editing.
  HTMLCanvasElement.prototype.getContext=function(this:HTMLCanvasElement,id:string,...args:unknown[]){
    if(id==='webgl2')return null;
    return Reflect.apply(old,this,[id,...args]);
  } as typeof old;
}
const params=new URLSearchParams(location.search);
const faces=params.has('faces');
void openScraplineWorkshopScene(surface,{
  presentation:params.has('title'),
  onFacePick:faces?(pick,pointer)=>{
    state.dataset.face=JSON.stringify({pick,pointer});
    renderer?.setSelected(pick.cell);
  }:undefined,
  onHover:faces?(cell,pick)=>{
    state.dataset.hovered=JSON.stringify({cell,pick});
    renderer?.setGhost(cell?{...cell,kind:'wedge',rotation:1,paint:0}:null,!!pick);
  }:undefined,
  onSelect(cell){
    state.dataset.selected=JSON.stringify(cell);state.dataset.selections=String(++selections);
    renderer?.setSelected(cell);
  },
}).then(next=>{
  renderer=next;next.setBlueprint(assembly);next.setLayer(1);next.setSelected({x:0,y:1,z:0});
  if(faces)next.setGhost({x:1,y:1,z:1,kind:'armor',rotation:0,paint:0},true);
  edit.onclick=()=>{state.dataset.edits=String(++edits);next.setBlueprint(assembly.slice(0,-1));};
  drive.onclick=()=>{
    if(state.dataset.drive==='1'){
      next.setDrivePose(null);state.dataset.drive='0';
    }else{
      next.setDrivePose({x:1.75,y:1.55,z:15.5,yaw:.33,pitch:.055,roll:.13});
      state.dataset.drive='1';
    }
  };
  let opponentStep=0;
  opponent.onclick=()=>{
    if(opponentStep===0){
      next.setOpponent(assembly,{x:6.4,y:1.55,z:20.9,yaw:-2.2,pitch:0,roll:0});
    }else if(opponentStep===1){
      next.setOpponentPose({x:5.7,y:1.49,z:24.1,yaw:-2.4,pitch:.02,roll:.09});
    }else next.setOpponent(null);
    state.dataset.opponent=String(++opponentStep);
  };
  state.textContent='Ready · stacked assembly · active layer +1';
  window.addEventListener('pagehide',()=>next.dispose(),{once:true});
}).catch(()=>{state.textContent='WebGL unavailable · editing remains available';});
let renderer:Awaited<ReturnType<typeof openScraplineWorkshopScene>>|undefined;
