'use strict';
const crypto=require('node:crypto');
const SCOPES=new Set(['read','stage','install']);
const TOKEN=/^smp_([a-f0-9]{24})\.([A-Za-z0-9_-]{43})$/;
const hash=x=>crypto.createHash('sha256').update(x).digest();
const deny=(code,message)=>{throw {code,message};};
function createServiceTokens({clock=()=>Date.now()}={}){
 const rows=new Map();
 function prune(){for(const [id,row] of rows)if(row.expiresAt<=clock())rows.delete(id);}
 function list(){prune();return [...rows.values()].map(({hash,actor,...safe})=>safe);}
 function issue(body,actor){
   prune();if(rows.size>=10)deny('QUOTA_EXCEEDED','Maximum active Minecraft service tokens reached.');
   const {label,scopes,minutes}=body||{};
   if(typeof label!=='string'||!/^[A-Za-z0-9 ._-]{1,60}$/.test(label)||!Array.isArray(scopes)||!scopes.length||scopes.length>3||scopes.some(s=>!SCOPES.has(s))||!Number.isInteger(minutes)||minutes<5||minutes>120||body.confirmation!=='issue-service-token')deny('VALIDATION_ERROR','Choose a label, scopes, 5–120 minute expiry and explicitly confirm.');
   const id=crypto.randomBytes(12).toString('hex'),secret=crypto.randomBytes(32).toString('base64url'),row={id,label,scopes:[...new Set(scopes)],expiresAt:clock()+minutes*60000,actor,hash:hash(secret),service:'trycord-smp'};
   rows.set(id,row);const {hash:_,actor:__,...safe}=row;return {...safe,token:'smp_'+id+'.'+secret};
 }
 function authenticate(value,scope){
   prune();const m=String(value||'').match(TOKEN);const row=m&&rows.get(m[1]);if(!row||!crypto.timingSafeEqual(row.hash,hash(m[2])))deny('AUTH_REQUIRED','Invalid or expired Minecraft service credential.');
   if(!row.scopes.includes(scope))deny('PERMISSION_DENIED','Minecraft service credential lacks required scope.');
   return {id:row.id,actor:row.actor,scope};
 }
 function revoke(id){if(!rows.delete(id))deny('NOT_FOUND','Minecraft service token not found.');return {revoked:true};}
 return {list,issue,authenticate,revoke};
}
module.exports={createServiceTokens};
