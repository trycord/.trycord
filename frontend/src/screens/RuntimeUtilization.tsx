import { numeric, record, utilization, type MetricRecord } from './runtimeHistory';

const format=(v:number|null,digits=1)=>v===null?'—':v.toLocaleString(undefined,{maximumFractionDigits:digits});
function Ring({label,used,total,unit,detail,color}:{label:string;used:unknown;total:unknown;unit:string;detail:string;color:string}){
  const u=numeric(used),t=numeric(total),ratio=utilization(u,t);
  const fraction=ratio?.filled??0;
  return <article className="ta-observatory-ring">
    <h4>{label}</h4>
    <div className="ta-observatory-ring-visual">
      <svg viewBox="0 0 96 96" role="img" aria-label={ratio?label+': '+format(ratio.percent)+' percent':label+': not available'}>
        <circle cx="48" cy="48" r="39" stroke="currentColor" opacity=".14" strokeWidth="9" fill="none"/>
        {ratio?<circle cx="48" cy="48" r="39" stroke={color} strokeWidth="9" fill="none" pathLength="100" strokeDasharray={fraction+' '+(100-fraction)} transform="rotate(-90 48 48)" />:null}
      </svg>
      <strong>{ratio?format(ratio.percent)+'%':'—'}</strong>
    </div>
    <p>{format(u,unit===' cores'?2:1)} / {format(t,unit===' cores'?2:1)}{unit}</p>
    <small>{detail}</small>
  </article>;
}
export function RuntimeUtilization({runtime,last}:{runtime:MetricRecord;last:MetricRecord}) {
  const host=record(runtime.host),threads=record(runtime.cpuThreads);
  const cpu=numeric(last.cpuOneCorePercent);
  const available=numeric(host.availableCpuCount),quota=numeric(host.cgroupCpuQuota);
  const cores=available===null?null:Math.min(available,quota??available);
  const rss=numeric(last.rssBytes),memory=numeric(host.visibleMemoryBytes);
  return <section className="ta-observatory-utilization" aria-label="Live utilization charts">
    <Ring label="CPU capacity" used={cpu===null?null:cpu/100} total={cores} unit=" cores" detail="Backend CPU / visible CPU capacity" color="var(--brand, #ff4d24)"/>
    <Ring label="Memory share" used={rss===null?null:rss/1048576} total={memory===null?null:memory/1048576} unit=" MiB" detail="Backend RSS / visible memory (not system usage)" color="var(--obs-green, #73cbb1)"/>
    <Ring label="Job slots" used={runtime.active} total={runtime.workers} unit="" detail="Active background jobs / worker slots" color="var(--obs-blue, #6db9ed)"/>
    <Ring label="CPU thread pool" used={threads.active} total={threads.configuredThreads} unit="" detail={threads.mode==='single'?'Single-thread mode · no CPU pool':'Active threads / configured ceiling'} color="var(--obs-purple, #b7a3ec)"/>
  </section>;
}
