import {describe,expect,it} from 'vitest';
import {SCRAPLINE_ROTATION_COUNT,mirrorScraplineRotation,scraplineBasis,scraplineOrientationValid,turnScraplineRotation,type ScraplineAxis} from '../../src/features/activities/scraplineOrientation';
import {inspectScraplineBlueprint,parseScraplineBlueprint,scraplineEngineeringCapacity,scraplineParts,serializeScraplineBlueprint,type ScraplinePart} from '../../src/features/activities/scraplineAssembly';
import {editScrapline,makeScraplineEditor,mirroredScraplineEdits} from '../../src/features/activities/scraplineEditor';
const p=(x:number,y:number,z:number)=>({x,y,z});
const axes=['x','y','z'] as const;
const cross=(a:ReturnType<typeof p>,b:ReturnType<typeof p>)=>p(a.y*b.z-a.z*b.y||0,a.z*b.x-a.x*b.z||0,a.x*b.y-a.y*b.x||0);

describe('Scrapline 3D assembly controls',()=>{
  it('pins archive yaw IDs and keeps all 24 orientations proper and unique',()=>{
    expect(Array.from({length:4},(_,i)=>scraplineBasis(i))).toEqual([
      [p(1,0,0),p(0,1,0),p(0,0,1)],[p(0,0,-1),p(0,1,0),p(1,0,0)],
      [p(-1,0,0),p(0,1,0),p(0,0,-1)],[p(0,0,1),p(0,1,0),p(-1,0,0)],
    ]);
    expect(SCRAPLINE_ROTATION_COUNT).toBe(24);
    const all=Array.from({length:24},(_,i)=>scraplineBasis(i));
    expect(new Set(all.map(x=>JSON.stringify(x))).size).toBe(24);
    for(const [a,b,c] of all)expect(cross(a,b)).toEqual(c);
    for(const invalid of [-1,24,1.5,NaN,null,'0'])expect(scraplineOrientationValid(invalid)).toBe(false);
  });
  it('turns on local rather than global axes, with signed turns and exact inverses',()=>{
    for(let i=0;i<24;i++)for(const axis of axes){
      const turned=turnScraplineRotation(i,axis);
      const old=scraplineBasis(i),next=scraplineBasis(turned);
      expect(next[axes.indexOf(axis)]).toEqual(old[axes.indexOf(axis)]);
      expect(turnScraplineRotation(turned,axis,-1)).toBe(i);
      expect(turnScraplineRotation(i,axis,4)).toBe(i);
      expect(turnScraplineRotation(i,axis,-3)).toBe(turned);
      expect(turned).not.toBe(i);
    }
    expect(turnScraplineRotation(0,'y')).toBe(1);
    expect(turnScraplineRotation(turnScraplineRotation(0,'x'),'y'))
      .not.toBe(turnScraplineRotation(turnScraplineRotation(0,'y'),'x'));
  });
  it('mirrors the global up/forward components but retains right-handedness on every plane',()=>{
    const reflected=(v:ReturnType<typeof p>,axis:ScraplineAxis)=>({...v,[axis]:-v[axis]||0});
    for(let i=0;i<24;i++)for(const axis of axes){
      const old=scraplineBasis(i),m=mirrorScraplineRotation(i,axis),[r,u,f]=scraplineBasis(m);
      expect(u).toEqual(reflected(old[1],axis));
      expect(f).toEqual(reflected(old[2],axis));
      expect(cross(r,u)).toEqual(f);
      expect(mirrorScraplineRotation(m,axis)).toBe(i);
    }
    expect(mirrorScraplineRotation(1,'x')).toBe(3);
  });
  it('deduplicates mirror-plane edits and retains real connected grid checks',()=>{
    const part:ScraplinePart={x:1,y:0,z:0,kind:'track',rotation:16,paint:0};
    const mirrored=mirroredScraplineEdits({...part,part},['x','y','x','z']);
    expect(mirrored.map(e=>[e.x,e.y,e.z])).toEqual([[1,0,0],[-1,0,0]]);
    const editor=makeScraplineEditor([{x:0,y:0,z:0,kind:'core',rotation:0,paint:0}]);
    expect(editScrapline(editor,mirrored)?.now).toHaveLength(3);
    const disconnected={...part,x:4};
    expect(editScrapline(editor,mirroredScraplineEdits({...disconnected,part:disconnected},['x']))).toBeNull();
  });
  it('reads legacy archives and serializes new orientations/track without reducing grid limit',()=>{
    const core:ScraplinePart={x:0,y:0,z:0,kind:'core',rotation:0,paint:0};
    const track:ScraplinePart={x:1,y:0,z:0,kind:'track',rotation:22,paint:0};
    const old:ScraplinePart={...track,kind:'wheel',rotation:3};
    expect(parseScraplineBlueprint(JSON.stringify({version:1,parts:[core,old]}))).toEqual([core,old]);
    expect(parseScraplineBlueprint(serializeScraplineBlueprint([core,track]))).toEqual([core,track]);
    expect(scraplineParts.track).toMatchObject({mass:4.8,draw:2,supply:0,health:75,occupiedCells:1});
    const battery:ScraplinePart={...track,x:0,y:1,rotation:0,kind:'battery'};
    const report=inspectScraplineBlueprint([core,track,{...track,x:-1},battery]);
    expect(report).toMatchObject({tracks:2,occupiedCells:4,powerDraw:4,powerSupply:6,ready:true});
    expect(report.capacity).toBe(scraplineParts.track.capacity*2+scraplineParts.battery.capacity);
    expect(report.cost).toBe(scraplineParts.track.cost*2+scraplineParts.battery.cost);
    expect([750,1500,2000,5000,10000].map(scraplineEngineeringCapacity)).toEqual([750,1500,2000,5000,10000]);
    expect(scraplineEngineeringCapacity(99999)).toBe(750);
  });
});
