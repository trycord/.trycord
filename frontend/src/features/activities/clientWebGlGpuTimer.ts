type TimerExtension={TIME_ELAPSED_EXT:number;GPU_DISJOINT_EXT:number};
const MAX_PENDING=4;
const EVERY_N_FRAMES=4;

/** Diagnostic sample only; never synchronize the GPU or run in a player build. */
export function createAetherWebGlGpuTimer(gl:WebGL2RenderingContext){
  const ext=gl.getExtension('EXT_disjoint_timer_query_webgl2') as TimerExtension|null;
  if(!ext)return null;
  let active:WebGLQuery|null=null,remaining=0,live=true,last:number|null=null;
  const pool:WebGLQuery[]=[],pending:WebGLQuery[]=[];
  function clearPending(){
    for(const query of pending.splice(0))pool.push(query);
    last=null;
  }
  function poll(){
    if(!live||active||gl.isContextLost())return;
    if(gl.getParameter(ext!.GPU_DISJOINT_EXT)){clearPending();return;}
    const next=pending[0];
    if(!next||!gl.getQueryParameter(next,gl.QUERY_RESULT_AVAILABLE))return;
    // The device may go disjoint between the first flag read and availability.
    if(gl.getParameter(ext!.GPU_DISJOINT_EXT)){clearPending();return;}
    const ns:unknown=gl.getQueryParameter(next,gl.QUERY_RESULT);
    pool.push(pending.shift()!);
    if(typeof ns==='number'&&Number.isFinite(ns)&&ns>0)last=ns/1e6;
  }
  function begin(){
    if(!live||active||gl.isContextLost())return;
    poll();
    if(remaining>0){remaining--;return;}
    if(pending.length>=MAX_PENDING||gl.getQuery(ext!.TIME_ELAPSED_EXT,gl.CURRENT_QUERY)!==null)return;
    const query=pool.pop()??gl.createQuery();
    if(!query)return;
    gl.beginQuery(ext!.TIME_ELAPSED_EXT,query);active=query;
    remaining=EVERY_N_FRAMES-1;
  }
  function end(){
    if(!active)return;
    if(!gl.isContextLost())gl.endQuery(ext!.TIME_ELAPSED_EXT);
    pending.push(active);active=null;
  }
  return {
    begin,end,poll,
    get lastMs(){return live&&!gl.isContextLost()?last:null;},
    reset(){if(active)end();clearPending();remaining=0;},
    dispose(){
      if(!live)return;if(active)end();live=false;last=null;
      for(const query of [...pool,...pending])gl.deleteQuery(query);
      pool.length=pending.length=0;
    },
  };
}
