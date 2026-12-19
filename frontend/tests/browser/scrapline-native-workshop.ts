import {
  createScraplineFineEditor, editScraplineFineEditor, importScraplineFineWorkspace, newScraplineFineWorkspace,
  parseScraplineFineWorkspace, redoScraplineFineEditor, serializeScraplineFineWorkspace, undoScraplineFineEditor,
  SCRAPLINE_FINE_LIMITS, type ScraplineFinePart, type ScraplineFineEditor,
} from '../../src/features/activities/scraplineFineWorkspace';
import {
  openScraplineWorkshopScene, type WorkshopFacePick, type WorkshopPointer, type WorkshopNativeBlock,
} from '../../src/features/activities/scraplineWorkshopScene';
import { scraplineDefaultControls } from '../../src/features/activities/scraplineConstructionControls';
import { turnScraplineRotation } from '../../src/features/activities/scraplineOrientation';

const get=<T extends HTMLElement>(id:string)=>document.querySelector<T>('#'+id)!;
const surface=get('surface'), state=get<HTMLOutputElement>('state'),notice=get<HTMLOutputElement>('notice');
const palette=get<HTMLFieldSetElement>('palette'),capture=get<HTMLButtonElement>('capture');
const undo=get<HTMLButtonElement>('undo'),redo=get<HTMLButtonElement>('redo');
const exporter=get<HTMLButtonElement>('export'),importer=get<HTMLInputElement>('import'),legacy=get<HTMLInputElement>('import-v1');
const paletteButtons=Array.from(palette.querySelectorAll<HTMLButtonElement>('button[data-part]'));
const shapes=['cube','wedge','corner'] as const;
const paint={cube:1,wedge:2,corner:6} as const;
type FineShape=typeof shapes[number];
const controller=new AbortController();
const coordinate=(p:{x:number;y:number;z:number})=>p.x+','+p.y+','+p.z;
const sizeLimit=1_500_000;
let renderer:Awaited<ReturnType<typeof openScraplineWorkshopScene>>|undefined;
let editor=createScraplineFineEditor(newScraplineFineWorkspace()),selection:FineShape='cube',rotation=0;
let serial=0,importGeneration=0,locked=false,aim:WorkshopFacePick|null=null;
const lastView={x:.22,y:.71,z:4.7,yaw:Math.PI,pitch:.074};
const inputControls={...scraplineDefaultControls,repeat:0};
const sameId=(id:string)=>editor.now.parts.some(p=>p.id===id);
const nextId=()=>{let id:string;do{id='review-'+(++serial);}while(sameId(id));return id;};
const nextPlaceId=()=>{let n=serial+1;while(sameId('review-'+n))n++;return 'review-'+n;};
function partAt(hit:WorkshopFacePick){
  const owner=editor.now.grid.ownerAt(hit.cell);
  return owner?editor.now.parts.find(p=>p.id===owner):undefined;
}
const block=(p:ScraplineFinePart):WorkshopNativeBlock=>({
  ...p.anchor,kind:p.kind,rotation:p.rotation,paint:p.paint,extent:p.layout==='fine'?1:2,
});
const draft=(anchor:WorkshopFacePick['adjacent'],id:string):ScraplineFinePart=>({
  id,kind:selection,layout:'fine',rotation,paint:paint[selection],anchor,
});
function showAim(hit:WorkshopFacePick|null){
  aim=hit;
  const target=hit&&partAt(hit);
  state.dataset.target=target?.id??'';
  state.dataset.targetRotation=String(target?.rotation??0);
  state.dataset.snap=hit?coordinate(hit.adjacent):'';
  if(!renderer||!hit){renderer?.setNativeGhost(null,false);return;}
  const part=draft(hit.adjacent,nextPlaceId());
  // A single-cell fine shape is contiguous once its adjacent occupied
  // face agrees with the model. Keep hover on the spatial index; validate and
  // rebuild the entire draft only when committing an actual edit.
  const grid=editor.now.grid,limits=SCRAPLINE_FINE_LIMITS;
  const inLimits=(['x','y','z'] as const).every(axis=>part.anchor[axis]>=limits.min[axis]&&part.anchor[axis]<=limits.max[axis]);
  renderer.setNativeGhost(block(part),!!target&&!grid.ownerAt(part.anchor)&&inLimits
    &&editor.now.parts.length<limits.maxParts&&grid.cellCount<limits.maxCells);
}
function update(next:ScraplineFineEditor,event:string){
  editor=next;
  const placements=editor.now.parts.map(block),cells=editor.now.parts.flatMap(p=>editor.now.grid.cellsFor(p.id)??[]);
  renderer?.setNativeGrid(placements,cells);
  state.dataset.draft=serializeScraplineFineWorkspace(editor.now);
  state.dataset.parts=String(placements.length);state.dataset.occupied=String(cells.length);state.dataset.action=event;
  state.value=placements.length+' installed · '+cells.length+' occupied fine cells';
  undo.disabled=!editor.undo.length;redo.disabled=!editor.redo.length;showAim(aim);
}
function pick(hit:WorkshopFacePick,pointer?:WorkshopPointer){
  if(!locked||!pointer)return;
  if(pointer.button===0){
    const part=draft(hit.adjacent,nextId()),next=editScraplineFineEditor(editor,{place:[part]});
    if(next){update(next,'place');notice.value='Placed '+selection+' at '+coordinate(hit.adjacent)+'.';}
    else notice.value='Placement rejected by the v2 workspace.';
  }else if(pointer.button===2){
    const part=partAt(hit),next=part&&editScraplineFineEditor(editor,{remove:[part.id]});
    if(next){update(next,'remove');notice.value='Removed '+part.kind+'.';}
    else notice.value='Removal would disconnect the build or remove its core.';
  }
}
function select(shape:FineShape){
  selection=shape;state.dataset.selected=shape;
  for(const button of paletteButtons)button.setAttribute('aria-pressed',String(button.dataset.part===shape));
  showAim(aim);
}
for(const button of paletteButtons)button.addEventListener('click',()=>select(button.dataset.part as FineShape));
capture.addEventListener('click',()=>locked?renderer?.releaseBuildLock():renderer?.requestBuildLock());
undo.addEventListener('click',()=>{update(undoScraplineFineEditor(editor),'undo');notice.value='Undid the last edit.';});
redo.addEventListener('click',()=>{update(redoScraplineFineEditor(editor),'redo');notice.value='Redid the last edit.';});
document.addEventListener('keydown',(event)=>{
  if(!locked||event.repeat)return;
  const index=['Digit1','Digit2','Digit3'].indexOf(event.code);
  if(index>=0){event.preventDefault();select(shapes[index]!);return;}
  if(event.code==='KeyR'){
    event.preventDefault();
    const part=aim&&partAt(aim);
    if(part&&part.kind!=='core'){
      const changed={...part,rotation:turnScraplineRotation(part.rotation,'y')};
      const next=editScraplineFineEditor(editor,{remove:[part.id],place:[changed]});
      if(next){update(next,'rotate');notice.value='Rotated the aimed '+part.kind+'.';}
      else notice.value='Rotation rejected by the v2 workspace.';
    }else{
      rotation=turnScraplineRotation(rotation,'y');
      notice.value='Rotated the next fine part.';
      showAim(aim);
    }
  }else if(event.ctrlKey&&(event.code==='KeyZ'||event.code==='KeyY')){
    event.preventDefault();
    if(event.code==='KeyY'||event.shiftKey){if(editor.redo.length)redo.click();}
    else if(editor.undo.length)undo.click();
  }
}, {signal:controller.signal});
exporter.addEventListener('click',()=>{
  const url=URL.createObjectURL(new Blob([serializeScraplineFineWorkspace(editor.now)],{type:'application/json'}));
  const link=document.createElement('a');link.href=url;link.download='scrapline-native-v2.json';link.click();
  setTimeout(()=>URL.revokeObjectURL(url),30_000);
}, {signal:controller.signal});
function wireImport(input:HTMLInputElement,v1=false){
  input.addEventListener('change',()=>{
    const file=input.files?.[0];
    input.value='';
    if(!file)return;
    const generation=++importGeneration,label=v1?'legacy v1':'native v2';
    if(file.size>sizeLimit){notice.value='Rejected: '+label+' archive exceeds the file limit.';return;}
    void file.text().then(text=>{
      if(controller.signal.aborted||generation!==importGeneration)return;
      const incoming=v1?importScraplineFineWorkspace(text):parseScraplineFineWorkspace(text);
      if(!incoming){notice.value='Rejected: not a valid '+label+' workspace. Draft unchanged.';return;}
      update(createScraplineFineEditor(incoming),v1?'import-v1-copy':'import');
      notice.value=v1?'Created a detached v2 copy; exact source v1 text retained.':
        'Imported an isolated v2 draft; no save slot changed.';
    }).catch(()=>{if(generation===importGeneration)notice.value='Could not read the '+label+' file.';});
  },{signal:controller.signal});
}
wireImport(importer);wireImport(legacy,true);
window.addEventListener('pagehide',()=>controller.abort(),{once:true});
void openScraplineWorkshopScene(surface,{
  signal:controller.signal,firstPerson:true,nativeGrid:true,constructionPose:lastView,controls:inputControls,
  onPointerLock(active){
    locked=active;state.dataset.locked=String(active);
    capture.textContent=active?'Release cursor':'Enter first-person edit';
    if(!active)showAim(null);
  },
  onCaptureError(){notice.value='Could not capture the pointer.';},
  onFinePick:pick,onFineHover:showAim,
}).then(scene=>{
  if(controller.signal.aborted){scene.dispose();return;}
  renderer=scene;
  capture.disabled=palette.disabled=exporter.disabled=importer.disabled=legacy.disabled=false;
  state.dataset.phase='ready';select('cube');update(editor,'open');
}).catch(error=>{
  state.dataset.phase='failed';
  state.value=error instanceof Error?error.message:'Native workshop unavailable';
});
