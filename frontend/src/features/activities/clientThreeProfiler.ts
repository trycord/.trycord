export type AetherRenderBackend='webgl2'|'webgpu';
export type AetherRenderCounters={
  drawCalls:number|null;triangles:number|null;lines:number|null;points:number|null;
  geometryObjects:number|null;textureObjects:number|null;
};
export type AetherDrawingBuffer=Readonly<{width:number;height:number}>;
export type AetherTimingWindow=Readonly<{samples:number;lastMs:number|null;p50Ms:number|null;p95Ms:number|null}>;
export type AetherThreeProfile=Readonly<{
  backend:AetherRenderBackend;
  drawingBuffer:AetherDrawingBuffer|null;
  renderCallWallTime:AetherTimingWindow;
  submitInterval:AetherTimingWindow;
  ignoredIdleGaps:number;
  counters:AetherRenderCounters|null;
  gpuFrameMs:number|null;gpuMemoryBytes:null;assetLoadMs:null;
}>;

export const AETHER_PROFILE_SAMPLES=180;
export const AETHER_PROFILE_IDLE_MS=250;
const empty=()=>({samples:0,lastMs:null,p50Ms:null,p95Ms:null});

class SampleRing {
  private cursor=0;
  private used=0;
  private readonly data=new Float64Array(AETHER_PROFILE_SAMPLES);
  push(milliseconds:number){
    if(!Number.isFinite(milliseconds)||milliseconds<0)return;
    this.data[this.cursor]=milliseconds;
    this.cursor=(this.cursor+1)%this.data.length;
    this.used=Math.min(this.used+1,this.data.length);
  }
  clear(){this.cursor=0;this.used=0;}
  snapshot():AetherTimingWindow{
    if(!this.used)return empty();
    const sorted=this.data.slice(0,this.used).sort();
    const rank=(percentile:number)=>sorted[Math.ceil(percentile*this.used)-1]!;
    return {samples:this.used,lastMs:this.data[(this.cursor-1+this.data.length)%this.data.length]!,
      p50Ms:rank(.50),p95Ms:rank(.95)};
  }
}
function counter(value:unknown){
  return typeof value==='number'&&Number.isSafeInteger(value)&&value>=0?value:null;
}
export function aetherRenderCounters(info:{render?:unknown;memory?:unknown},backend:AetherRenderBackend):AetherRenderCounters {
  const render=info.render as Partial<Record<string,unknown>>|undefined;
  const memory=info.memory as Partial<Record<string,unknown>>|undefined;
  return {drawCalls:counter(render?.[backend==='webgl2'?'calls':'drawCalls']),
    triangles:counter(render?.triangles),lines:counter(render?.lines),points:counter(render?.points),
    geometryObjects:counter(memory?.geometries),textureObjects:counter(memory?.textures)};
}
/** Three's WebGPU info may accumulate across submits. JS cannot interleave its
 * animation-frame reset with a synchronous render call; take a delta within
 * that call. A reset/unexposed counter remains unsupported, not zero. */
export function aetherWebGpuSubmission(before:AetherRenderCounters,after:AetherRenderCounters):AetherRenderCounters {
  const delta=(key:'drawCalls'|'triangles'|'lines'|'points')=>{
    const a=before[key],b=after[key];return a!==null&&b!==null&&b>=a?b-a:null;
  };
  return {...after,drawCalls:delta('drawCalls'),triangles:delta('triangles'),lines:delta('lines'),points:delta('points')};
}

export class AetherThreeProfileWindow {
  private readonly calls=new SampleRing();
  private readonly submits=new SampleRing();
  private previous: number|null=null;
  private lastCounters:AetherRenderCounters|null=null;
  private ignored=0;
  markGap(){this.previous=null;}
  reset(){this.calls.clear();this.submits.clear();this.previous=null;this.lastCounters=null;this.ignored=0;}
  record(start:number,end:number,counters:AetherRenderCounters|null){
    if(!Number.isFinite(start)||!Number.isFinite(end)||end<start){this.markGap();return;}
    this.calls.push(end-start);
    if(this.previous!==null){
      const gap=start-this.previous;
      if(gap>AETHER_PROFILE_IDLE_MS)this.ignored=Math.min(Number.MAX_SAFE_INTEGER,this.ignored+1);
      else if(gap>0)this.submits.push(gap);
    }
    this.previous=start;
    this.lastCounters=counters?{...counters}:null;
  }
  snapshot(backend:AetherRenderBackend,buffer:AetherDrawingBuffer|null,gpuFrameMs:number|null=null):AetherThreeProfile{
    const drawingBuffer=buffer&&(counter(buffer.width)??0)>0&&(counter(buffer.height)??0)>0?{...buffer}:null;
    return {backend,drawingBuffer,renderCallWallTime:this.calls.snapshot(),submitInterval:this.submits.snapshot(),
      ignoredIdleGaps:this.ignored,counters:this.lastCounters?{...this.lastCounters}:null,
      gpuFrameMs,gpuMemoryBytes:null,assetLoadMs:null};
  }
}
