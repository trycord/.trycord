export type RelayRendererStats = { draws:number; triangles:number; atlasBytes:number; shaderSetupMs:number };
export type RelayFrameReport = {
  frames:number; fps:number; p50Ms:number; p95Ms:number; renderP50Ms:number;
};
const scales=[1,.9,.8,.7] as const;
const windowMs=950;
const percentile=(sorted:number[],fraction:number)=>sorted[Math.ceil(fraction*sorted.length)-1]??0;

/** React-independent local observer. Background and paused time are never sampled. */
export class RelayFrameMonitor {
  private intervals:number[]=[];
  private renders:number[]=[];
  private total=0;
  private slow=0;
  private fast=0;
  private tier=0;
  get scale(){return scales[this.tier]!;}

  resetWindow(){
    this.intervals=[];this.renders=[];this.total=0;this.slow=0;this.fast=0;
  }

  sample(intervalMs:number,renderMs:number,adaptive:boolean):RelayFrameReport|null {
    if(!Number.isFinite(intervalMs)||intervalMs<=0||!Number.isFinite(renderMs)||renderMs<0)return null;
    // Ignore tab suspension/resume spikes, without claiming their time was rendering.
    if(intervalMs>500){this.resetWindow();return null;}
    this.intervals.push(intervalMs);this.renders.push(renderMs);this.total+=intervalMs;
    if(this.total<windowMs||this.intervals.length<3)return null;
    const intervals=this.intervals.sort((a,b)=>a-b),renders=this.renders.sort((a,b)=>a-b);
    const report={frames:intervals.length,fps:intervals.length*1000/this.total,
      p50Ms:percentile(intervals,.5),p95Ms:percentile(intervals,.95),renderP50Ms:percentile(renders,.5)};
    this.intervals=[];this.renders=[];this.total=0;
    if(!adaptive){this.slow=0;this.fast=0;this.tier=0;}
    else{
      this.slow=report.p50Ms>26&&report.p95Ms>30?this.slow+1:0;
      this.fast=report.p50Ms<19&&report.p95Ms<23?this.fast+1:0;
      if(this.slow>=2&&this.tier<scales.length-1){this.tier++;this.slow=0;}
      if(this.fast>=4&&this.tier>0){this.tier--;this.fast=0;}
    }
    return report;
  }
}

export function relayMipByteEstimate(size:number,layers:number){
  let bytes=0;
  for(let side=size;side>=1;side=Math.floor(side/2))bytes+=side*side*layers*4;
  return bytes;
}
