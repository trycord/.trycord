import {describe,expect,it,vi} from 'vitest';
import {createAetherWebGlGpuTimer} from '../../src/features/activities/clientWebGlGpuTimer';
function fixture(supported=true){
  let ready=false,disjoint=false,owner=false,serial=0;
  const gl={
    getExtension:vi.fn(()=>supported?{TIME_ELAPSED_EXT:1,GPU_DISJOINT_EXT:2}:null),
    CURRENT_QUERY:3,QUERY_RESULT_AVAILABLE:4,QUERY_RESULT:5,
    getParameter:vi.fn(()=>disjoint),
    getQuery:vi.fn(()=>owner?{}:null),
    getQueryParameter:vi.fn((_q:unknown,key:number)=>key===4?ready:3500000),
    createQuery:vi.fn(()=>({id:++serial})),beginQuery:vi.fn(),endQuery:vi.fn(),deleteQuery:vi.fn(),isContextLost:()=>false,
  };
  return {gl,typed:gl as unknown as WebGL2RenderingContext,setReady:()=>ready=true,disjoint:()=>disjoint=true,owner:()=>owner=true};
}
describe('Aether dev GPU sampling',()=>{
  it('reports unsupported without numeric CPU substitution',()=>expect(createAetherWebGlGpuTimer(fixture(false).typed)).toBeNull());
  it('reads nanoseconds only after availability and clears disjoint results',()=>{
    const f=fixture(),t=createAetherWebGlGpuTimer(f.typed)!;
    t.begin();t.end();t.poll();
    expect(t.lastMs).toBeNull();
    expect(f.gl.getQueryParameter.mock.calls.map(x=>x[1])).toEqual([4]);
    f.setReady();t.poll();expect(t.lastMs).toBe(3.5);
    f.disjoint();t.poll();expect(t.lastMs).toBeNull();
    t.dispose();expect(f.gl.deleteQuery).toHaveBeenCalledTimes(1);
  });
  it('never owns more than four unresolved queries and respects another query',()=>{
    const f=fixture(),t=createAetherWebGlGpuTimer(f.typed)!;
    f.owner();t.begin();expect(f.gl.beginQuery).not.toHaveBeenCalled();
    const g=fixture(),u=createAetherWebGlGpuTimer(g.typed)!;
    for(let i=0;i<80;i++){u.begin();u.end();}
    expect(g.gl.createQuery).toHaveBeenCalledTimes(4);
    u.dispose();expect(g.gl.deleteQuery).toHaveBeenCalledTimes(4);
  });
});
