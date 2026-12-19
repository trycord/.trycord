import { mirrorScraplineRotation,type ScraplineAxis } from './scraplineOrientation';
import { changeScraplineBlueprint, scraplineCellKey, type ScraplineBlueprint, type ScraplinePart } from './scraplineAssembly';

export type ScraplineCell=Pick<ScraplinePart,'x'|'y'|'z'>;
export type ScraplineEdit={x:number;y:number;z:number;part:ScraplinePart|null};
export type ScraplineEditor={now:ScraplineBlueprint;undo:ScraplineBlueprint[];redo:ScraplineBlueprint[]};
const key=({x,y,z}:ScraplineCell)=>scraplineCellKey(x,y,z);
const HISTORY_SIZE=32;

export function makeScraplineEditor(now:ScraplineBlueprint):ScraplineEditor {
  return {now,undo:[],redo:[]};
}
export function editScrapline(editor:ScraplineEditor,edits:readonly ScraplineEdit[]):ScraplineEditor|null {
  if(!edits.length)return editor;
  const byCell=new Map(editor.now.map(part=>[key(part),part]));
  if(edits.every(({part,...at})=>{
    const old=byCell.get(key(at));
    return part?old?.kind===part.kind&&old.rotation===part.rotation&&old.paint===part.paint:!old;
  }))return editor;
  const next=changeScraplineBlueprint(editor.now,edits);
  if(!next)return null;
  return {now:next,undo:[...editor.undo.slice(-(HISTORY_SIZE-1)),editor.now],redo:[]};
}
export function undoScrapline(editor:ScraplineEditor):ScraplineEditor {
  const prior=editor.undo.at(-1);
  return prior?{now:prior,undo:editor.undo.slice(0,-1),redo:[...editor.redo,editor.now]}:editor;
}
export function redoScrapline(editor:ScraplineEditor):ScraplineEditor {
  const after=editor.redo.at(-1);
  return after?{now:after,undo:[...editor.undo,editor.now],redo:editor.redo.slice(0,-1)}:editor;
}

export function mirroredScraplineEdit(edit:ScraplineEdit,axis:ScraplineAxis='x'):ScraplineEdit[] {
  if(edit[axis]===0)return [edit];
  const mark={x:edit.x,y:edit.y,z:edit.z,[axis]:-edit[axis]};
  return [edit,{...mark,part:edit.part?{...edit.part,...mark,rotation:mirrorScraplineRotation(edit.part.rotation,axis)}:null}];
}

/** Expand an edit across multiple enabled planes without emitting duplicate
 * cells on a mirror plane. The caller still submits one validated edit. */
export function mirroredScraplineEdits(edit:ScraplineEdit,axes:readonly ScraplineAxis[]):ScraplineEdit[] {
  const unique=new Map([[key(edit),edit]]);
  for(const axis of new Set(axes)){
    for(const member of [...unique.values()]){
      const [,reflected]=mirroredScraplineEdit(member,axis);
      if(reflected)unique.set(key(reflected),reflected);
    }
  }
  return [...unique.values()];
}

export function copyScrapline(build:ScraplineBlueprint,selection:ReadonlySet<string>,at:ScraplineCell):ScraplinePart[] {
  return build.filter(part=>part.kind!=='core'&&selection.has(key(part)))
    .map(part=>({...part,x:part.x-at.x,y:part.y-at.y,z:part.z-at.z}));
}

export function pasteScrapline(editor:ScraplineEditor,parts:readonly ScraplinePart[],at:ScraplineCell) {
  const occupied=new Set(editor.now.map(key));
  const edits=parts.map(part=>{
    const p={...part,x:part.x+at.x,y:part.y+at.y,z:part.z+at.z};
    return {x:p.x,y:p.y,z:p.z,part:p};
  });
  // Reject overlap rather than silently destroying existing work. The core
  // connectivity check also means disconnected pasted clusters never commit.
  return edits.some(edit=>occupied.has(key(edit)))?null:editScrapline(editor,edits);
}

export const scraplineKey=key;
