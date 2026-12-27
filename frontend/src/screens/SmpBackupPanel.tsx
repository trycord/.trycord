import {useEffect,useState} from 'react';
import {request} from '../platform/api';
import {backendUrl} from '../platform/config';
import {readToken} from '../platform/token';
import {Button,Notice} from '../ui/primitives';
import {bytes} from './SystemMonitorHost';
const endpoint='/api/admin/smp-backups';
type Backup={id:string;size:number;createdAt:string};
type State={backups:Backup[];job:null|{status:'running'|'complete'|'failed';files?:number;total?:number|null;message?:string;result?:Backup};status:string;maxArchiveBytes:number};
export function SmpBackupPanel({backend,status,pending}:{backend:string;status:string;pending:boolean}){
 const [state,setState]=useState<State|null>(null),[error,setError]=useState(''),[note,setNote]=useState(''),[busy,setBusy]=useState(false),[reload,setReload]=useState(0),[confirm,setConfirm]=useState(false);
 const running=state?.job?.status==='running';
 useEffect(()=>{const ctrl=new AbortController();let alive=true,timer:ReturnType<typeof setTimeout>;
 async function poll(){try{const next=await request<State>('GET',endpoint,{expectedBackend:backend,cache:'no-store',signal:ctrl.signal});if(alive){setState(next);setError('');if(next.job?.status==='running')timer=setTimeout(poll,5000);}}catch(e){if(alive)setError(e instanceof Error?e.message:'Backup status unavailable.');}}
 void poll();return()=>{alive=false;ctrl.abort();clearTimeout(timer);};},[backend,reload]);
 async function create(){if(status!=='stopped'||pending||running)return;setBusy(true);setError('');setConfirm(false);try{const result=await request<{job:State['job']}>('POST',endpoint,{expectedBackend:backend,body:{confirmation:'create-world-backup'}});setState(old=>old?{...old,job:result.job}:old);setReload(r=>r+1);}catch(e){setError(e instanceof Error?e.message:'Backup could not be started.');}finally{setBusy(false);}}
 async function remove(id:string){if(!window.confirm('Permanently delete '+id+'? This cannot be undone.'))return;setBusy(true);setError('');try{await request('DELETE',endpoint+'/'+id,{expectedBackend:backend,body:{id,confirmation:'delete-world-backup'}});setNote('Backup deleted.');setReload(r=>r+1);}catch(e){setError(e instanceof Error?e.message:'Deletion failed.');}finally{setBusy(false);}}
 async function download(backup:Backup){if(backendUrl()!==backend)return setError('Selected backend changed. Reopen this page.');const token=readToken(backend);if(!token)return setError('Sign in before downloading.');setBusy(true);setError('');
 const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),180000);
 try{const response=await fetch(backend.replace(/\/+$/,'')+endpoint+'/'+encodeURIComponent(backup.id)+'/download',{headers:{Authorization:'Bearer '+token},cache:'no-store',redirect:'error',signal:ctrl.signal});if(!response.ok)throw Error('Backup download was refused.');
 const size=Number(response.headers.get('content-length'));if(!Number.isSafeInteger(size)||size<=0||size>256*1024**2)throw Error('Backup exceeds the download limit or lacks a valid size.');
 const reader=response.body?.getReader();if(!reader)throw Error('Download stream is unavailable.');let total=0;const chunks:BlobPart[]=[];try{for(;;){const r=await reader.read();if(r.done)break;total+=r.value.byteLength;if(total>size)throw Error('Download exceeded the expected size.');chunks.push(new Uint8Array(r.value));}}finally{await reader.cancel().catch(()=>{});}if(total!==size)throw Error('Backup download was incomplete.');
 const url=URL.createObjectURL(new Blob(chunks,{type:'application/gzip'})),link=document.createElement('a');link.href=url;link.download=backup.id;link.click();setTimeout(()=>URL.revokeObjectURL(url),30000);setNote('Backup downloaded.');
 }catch(e){setError(e instanceof Error?e.message:'Backup download failed.');}finally{clearTimeout(timer);setBusy(false);}}
 return <section className="ta-smp-backups" aria-label="Minecraft world backups"><h4>World backups</h4>
 <p>Create offline world-only archives with the Overworld, Nether and End. Server secrets, plugin configurations and session locks are not included. Keep a separate copy of the archive outside the Pi.</p><p>Limits: five archives, 1 GiB source world, 256 MiB compressed archive. No automatic restore or deletion.</p>
 {error?<Notice tone="bad">{error}</Notice>:null}{note?<Notice>{note}</Notice>:null}
 <div className="ta-system-actions"><Button tone="quiet" disabled={busy} onClick={()=>setReload(r=>r+1)}>Refresh backups</Button><Button disabled={busy||pending||running||status!=='stopped'} onClick={()=>setConfirm(true)}>Create world backup</Button></div>
 {status!=='stopped'?<p>Stop Minecraft normally before creating a consistent archive.</p>:null}
 {confirm?<div className="ta-system-confirm"><p>Create a backup while Minecraft remains stopped? The dashboard will block other Minecraft operations until the job finishes.</p><Button disabled={busy||pending||running||status!=='stopped'} onClick={()=>void create()}>Confirm backup</Button><Button tone="quiet" onClick={()=>setConfirm(false)}>Cancel</Button></div>:null}
 {running?<Notice>Backup in progress: {state?.job?.total?state.job.files+' / '+state.job.total+' files':'scanning world files'}.</Notice>:null}
 {state?.job?.status==='complete'?<Notice>World backup complete.</Notice>:null}{state?.job?.status==='failed'?<Notice tone="bad">{state.job.message||'World backup failed.'}</Notice>:null}
 {state?.backups.map(item=><div className="ta-smp-stage" key={item.id}><strong>{item.id}</strong><p>{bytes(item.size)} · {new Date(item.createdAt).toLocaleString()}</p><div className="ta-system-actions"><Button disabled={busy||pending||running} onClick={()=>void download(item)}>Download</Button><Button tone="danger" disabled={busy||pending||running} onClick={()=>void remove(item.id)}>Delete</Button></div></div>)}
 {state&&!state.backups.length?<p>No archives yet.</p>:null}
 </section>;
}
