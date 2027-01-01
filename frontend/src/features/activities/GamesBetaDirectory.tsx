import { useState } from 'react';
import { request } from '../../platform/api';
import { backendUrl } from '../../platform/config';
import { readToken } from '../../platform/token';
import { session } from '../../platform/session';
import { useStore } from '../../platform/useStore';
import { useRead } from '../../screens/PageDirectory';
type Game = {id:string;title:string;description:string};
type Status = {allowed:boolean;games:Game[]};
export default function GamesBetaDirectory(){
 const user=useStore(session).user;
 const [busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const status=useRead(async signal=>{
  if(user?.username!=='trycord_administrator')return {allowed:false,games:[]} as Status;
  try{return await request<Status>('GET','/api/game-beta/status',{signal,cache:'no-store'});}catch{return {allowed:false,games:[]} as Status;}
 },[user?.id,user?.username]);
 if(!status.data?.allowed||!status.data.games.length)return null;
 async function open(id:string){
  setBusy(true);setMessage('');
  try{
   const backend=backendUrl(),token=readToken(backend);if(!token)throw Error('Sign in to Trycord first.');
   const root=backend.replace(/\/+$/,'');
   const r=await fetch(root+'/api/game-beta/session',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({game:id,handoff:true}),credentials:'include',cache:'no-store',redirect:'error'});
   if(!r.ok)throw Error('The instance refused private beta access.');
   const {path,ticket}=await r.json();if(path!=='/playtest/games/'+id||!/^\/[a-z0-9/-]+$/.test(path))throw Error('Invalid beta launch response.');
   if(typeof ticket==='string'&&/^[a-f0-9]{64}$/.test(ticket)){
    // Navigate before setting the secure cookie: Wispbyte is a different site
    // and may block cookies on the cross-site API request. The fragment is not
    // sent to the server and the bootstrap removes it immediately.
    location.assign(root+'/playtest/games/launch#'+ticket);
   }else if(ticket===undefined){location.assign(root+path);}
   else throw Error('Invalid beta launch ticket.');
  }catch(e){setMessage(e instanceof Error?e.message:'Could not open private beta.');}finally{setBusy(false);}
 }
 return <section className="ef-activity-list" aria-labelledby="ef-private-beta-title">
  <div className="ef-activity-list-head"><div><p className="tb-kicker">Administrator only</p><h2 id="ef-private-beta-title">Private Games Beta</h2></div></div>
  <ul className="ef-activity-grid">{status.data.games.map(game=><li key={game.id} className="ef-activity-card"><div className="ef-activity-title-plate" data-title={game.id} aria-hidden="true"><span>{game.title}</span></div><div className="ef-activity-card-copy"><p className="tb-kicker">Private beta</p><h3>{game.title}</h3><p>{game.description}</p><button className="ui-button ui-button--quiet" type="button" disabled={busy} onClick={()=>void open(game.id)}>Open {game.title}</button></div></li>)}</ul>
  {message?<p role="status">{message}</p>:null}
 </section>;
}
