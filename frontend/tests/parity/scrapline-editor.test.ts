import { describe,expect,it } from 'vitest';
import { newScraplineBlueprint } from '../../src/features/activities/scraplineAssembly';
import {copyScrapline,editScrapline,makeScraplineEditor,mirroredScraplineEdit,pasteScrapline,redoScrapline,scraplineKey,undoScrapline,type ScraplineEdit} from '../../src/features/activities/scraplineEditor';
const cell=(x:number,y:number,z:number,rotation=0):ScraplineEdit=>({x,y,z,part:{x,y,z,kind:'wedge',rotation,paint:0}});

describe('Scrapline workshop edits',()=>{
  it('reflects attachment orientation and undoes both members atomically',()=>{
    const initial=makeScraplineEditor(newScraplineBlueprint());
    const reflected=mirroredScraplineEdit(cell(1,0,0,1));
    expect(reflected[1]?.part?.rotation).toBe(3);
    const changed=editScrapline(initial,reflected)!;
    expect(changed.now).toHaveLength(3);
    const undone=undoScrapline(changed);
    expect(undone.now).toHaveLength(1);
    expect(redoScrapline(undone).now).toEqual(changed.now);
  });
  it('copies stacked selections relative to the cursor and does not overwrite',()=>{
    const initial=makeScraplineEditor(newScraplineBlueprint());
    const build=editScrapline(initial,[cell(1,0,0),cell(1,1,0)])!;
    const parts=copyScrapline(build.now,new Set([scraplineKey({x:1,y:0,z:0}),scraplineKey({x:1,y:1,z:0})]),{x:1,y:0,z:0});
    expect(parts.map(part=>part.y)).toEqual([0,1]);
    expect(pasteScrapline(build,parts,{x:1,y:0,z:0})).toBeNull();
    expect(pasteScrapline(build,parts,{x:-1,y:0,z:0})?.now).toHaveLength(5);
    expect(pasteScrapline(build,parts,{x:-4,y:0,z:0})).toBeNull();
  });
});
