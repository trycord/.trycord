import type {RelayFrameReport, RelayRendererStats} from './relayRenderDiagnostics';
import './relay-diagnostics.css';

export type RelayGraphicsSnapshot={frames:RelayFrameReport; renderer:string; webgl?:RelayRendererStats; width:number; height:number; scale:number};

export function RelayGraphicsDiagnostics({report}:{report:RelayGraphicsSnapshot|null}){
  return <aside aria-label="Local graphics profiler" className="tc-relay-graphics-diagnostics">
    {!report?<div>Measuring active frames…</div>:<>
      <div>{report.renderer==='webgl2'?'WebGL2':report.renderer==='canvas2d'?'Canvas 2D':'Unknown renderer'} · {report.width} × {report.height} · {Math.round(report.scale*100)}% scale</div>
      <div>{report.frames.fps.toFixed(1)} FPS · frame p50 {report.frames.p50Ms.toFixed(1)} ms · p95 {report.frames.p95Ms.toFixed(1)} ms</div>
      <div>Render call p50 {report.frames.renderP50Ms.toFixed(1)} ms · GPU time not sampled</div>
      {report.webgl?<div>Arena + held gear: {report.webgl.draws} draws · {Math.round(report.webgl.triangles)} submitted triangles</div>:null}
      {report.webgl?<div>Atlas est. {(report.webgl.atlasBytes/1024).toFixed(1)} KiB · shader setup {report.webgl.shaderSetupMs.toFixed(1)} ms</div>:null}
    </>}
  </aside>;
}
