import { useId, useMemo, useState } from 'react';
import { Icon } from '../ui/Icon';
import { graphPath, metricPoints, numeric, type ResourceSample } from './runtimeHistory';

const MB = 1 / 1048576;
type Series = { label: string; key: string; color: string; factor?: number; counter?: boolean };
type Chart = { title: string; unit: string; minimum: number; series: Series[] };
const charts: Chart[] = [
  { title:'CPU utilization', unit:'%', minimum:100, series:[
    {label:'Process · one core = 100%',key:'cpuOneCorePercent',color:'var(--brand, #ff4d24)'},
    {label:'Event loop',key:'eventLoopUtilization',factor:100,color:'var(--obs-blue, #6db9ed)'}] },
  { title:'Process memory', unit:' MiB', minimum:1, series:[
    {label:'Resident memory',key:'rssBytes',factor:MB,color:'var(--obs-green, #73cbb1)'},
    {label:'JS heap used',key:'heapUsedBytes',factor:MB,color:'var(--obs-purple, #b7a3ec)'},
    {label:'External memory', key:'externalBytes',factor:MB,color:'var(--obs-amber, #efb667)'}] },
  { title:'Background worker activity', unit:'', minimum:1, series:[
    {label:'Worker slots',key:'workers',color:'var(--obs-neutral, #9aabbf)'},
    {label:'Running jobs',key:'activeJobs',color:'var(--brand, #ff4d24)'},
    {label:'Sleeping workers',key:'idleWorkers',color:'var(--obs-green, #73cbb1)'}] },
  { title:'CPU execution pool', unit:'', minimum:1, series:[
    {label:'Pool workers',key:'cpuThreads',color:'var(--obs-neutral, #9aabbf)'},
    {label:'Running tasks',key:'cpuThreadsActive',color:'var(--obs-blue, #6db9ed)'},
    {label:'Waiting CPU tasks',key:'cpuThreadsQueued',color:'var(--obs-amber, #efb667)'}] },
  { title:'Job processing', unit:'/s', minimum:1, series:[
    {label:'Completed jobs',key:'completedJobs',counter:true,color:'var(--obs-green, #73cbb1)'},
    {label:'Retries / failures',key:'retriesOrFailures',counter:true,color:'var(--obs-error, #ff8a87)'}] },
  { title:'Database claim activity', unit:'/s', minimum:1, series:[
    {label:'Claim queries',key:'claimQueries',counter:true,color:'var(--obs-blue, #6db9ed)'},
    {label:'Empty polls',key:'emptyPolls',counter:true,color:'var(--obs-purple, #b7a3ec)'},
    {label:'Claim errors',key:'claimErrors',counter:true,color:'var(--obs-error, #ff8a87)'}] },
];
function time(t:number, withDate:boolean) { const date=new Date(t);return (withDate?date.toLocaleDateString([], {month:'short',day:'numeric'})+' ':'')+date.toLocaleTimeString([], {hour:'2-digit',minute:'2-digit',second:'2-digit'}); }
function format(value:number|null,unit:string) {
  if (value === null) return '—';
  return value.toLocaleString(undefined,{maximumFractionDigits:unit==='/s'?2:1})+unit;
}
function RuntimeChart({chart,history,start,end,interval,expanded,onExpand}:{chart:Chart;history:ResourceSample[];start:number;end:number;interval:number;expanded:boolean;onExpand:()=>void}) {
  const id=useId();
  const data=chart.series.map(s=>({ ...s, points:metricPoints(history,s.key,s.factor??1,s.counter??false,interval).filter(p=>p.time>=start) }));
  const max=Math.max(chart.minimum,...data.flatMap(s=>s.points.map(p=>p.value??0)));
  const ceiling=Math.ceil(max*10)/10;
  const withDate=new Date(start).toDateString()!==new Date(end).toDateString();
  const any=data.some(s=>s.points.some(p=>p.value!==null));
  const latest=data.map(s=>s.points.at(-1)?.value??null);
  return <article className="ta-observatory-chart" data-expanded={expanded} aria-labelledby={id}>
    <div className="ta-observatory-chart-head"><h4 id={id}>{chart.title}</h4><button type="button" className="ta-observatory-expand" aria-label={(expanded?'Collapse ':'Expand ')+chart.title} aria-pressed={expanded} onClick={onExpand}><Icon name={expanded?'minimize':'maximize'} size={16}/></button></div>
    <div className="ta-observatory-legend">{data.map((s,i)=><div key={s.key}><span className="ta-observatory-dot" style={{background:s.color}}/><span>{s.label}</span><strong>{format(latest[i]??null,chart.unit)}</strong></div>)}</div>
    {any ? <div className="ta-observatory-plot">
      <div className="ta-observatory-axis"><span>{format(ceiling,chart.unit)}</span><span>{format(ceiling/2,chart.unit)}</span><span>0</span></div>
      <svg viewBox="0 0 300 88" preserveAspectRatio="none" role="img" aria-label={chart.title+' history; latest values listed above'}>
        {[0,44,88].map(y=><path key={y} d={'M0 '+y+' H300'} stroke="currentColor" opacity=".14" vectorEffect="non-scaling-stroke" />)}
        {data.map((s,i)=><g key={s.key}>
          <path d={graphPath(s.points,start,end,ceiling)} fill="none" stroke={s.color} strokeWidth="1.8" strokeDasharray={i===1?"5 3":i===2?"2 3":undefined} vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
          {s.points.filter((p,i)=>p.value!==null && (i===s.points.length-1||((p.gap||i===0||s.points[i-1]?.value===null) && (s.points[i+1]?.gap||s.points[i+1]?.value===null)))).map((p,i)=><circle key={i} cx={300*(p.time-start)/Math.max(1,end-start)} cy={88-88*p.value!/ceiling} r="1.7" fill={s.color}/>)}
        </g>)}
      </svg>
      <div className="ta-observatory-times"><span>{time(start,withDate)}</span><span>{time(end,withDate)}</span></div>
    </div> : <p className="ta-observatory-empty">Waiting for measured samples</p>}
  </article>;
}
export function RuntimeGraphs({history,intervalMs}:{history:ResourceSample[];intervalMs:unknown}) {
  const [range,setRange]=useState(15*60000);
  const [expanded,setExpanded]=useState<string|null>(null);
  const interval=numeric(intervalMs)??10000;
  const end=history.at(-1)?.time??0;
  // Do not fill the unobserved part of a window with invented zeroes.
  const start=Math.min(end-interval,Math.max(history[0]?.time??end,range?end-range:-Infinity));
  const visible=useMemo(()=>history.filter(p=>p.time>=start),[history,start]);
  return <section className="ta-observatory" aria-label="Live resource graphs">
    <div className="ta-observatory-head"><div><h3>Observatory</h3><p className="ta-config-copy">Measured on this backend · {visible.length} samples · volatile history</p></div>
      <label className="ta-observatory-range">Time window <select value={range} onChange={e=>setRange(Number(e.target.value))}><option value={300000}>5 minutes</option><option value={900000}>15 minutes</option><option value={3600000}>1 hour</option><option value={0}>All retained</option></select></label>
    </div>
    <div className="ta-observatory-grid">{charts.map(chart=><RuntimeChart key={chart.title} chart={chart} history={history} start={start} end={end} interval={interval} expanded={expanded===chart.title} onExpand={()=>setExpanded(old=>old===chart.title?null:chart.title)}/>)}</div>
    <p className="ta-config-copy">Gaps mean missing measurements. CPU can exceed 100% across multiple cores. Job rates are calculated from counters, not simulated. History resets on backend restart.</p>
  </section>;
}
