'use strict';

const {randomUUID}=require('node:crypto');
const MAX_CALLS=128, RING_MS=35000, LEASE_MS=30000, MAX_ACTIVE_MS=2*60*60*1000;

function makeDmCalls(clock=Date.now) {
  const calls=new Map(), seats=new Map();
  function remove(call){
    calls.delete(call.conversation);
    seats.delete(call.caller);
    seats.delete(call.peer);
  }
  function sweep(now){
    for(const call of calls.values()){
      if(now>=call.expires||call.active&&[call.caller,call.peer].some(id=>now-call.seen[id]>=LEASE_MS))remove(call);
    }
  }
  function read(conversation,viewer){
    const now=clock();sweep(now);
    const call=calls.get(conversation);
    if(!call||!belongs(call,viewer))return null;
    call.seen[viewer]=now;
    return {id:call.id,role:viewer===call.caller?'caller':'recipient',phase:call.active?'active':'ringing',
      ...(call.active?(viewer===call.caller?{answer:call.answer,candidates:call.recipientIce}:{offer:call.offer,candidates:call.callerIce}):{})};
  }
  function belongs(call,id){return id===call.caller||id===call.peer;}
  function action(conversation,viewer,peer,body){
    const now=clock();sweep(now);
    let call=calls.get(conversation);
    if(body?.action==='start'){
      if(call||viewer===peer||seats.has(viewer)||seats.has(peer)||calls.size>=MAX_CALLS)return false;
      call={id:randomUUID(),conversation,caller:viewer,peer,active:false,callerIce:[],recipientIce:[],expires:now+RING_MS,seen:Object.assign(Object.create(null),{[viewer]:now,[peer]:now})};
      calls.set(conversation,call);seats.set(viewer,call);seats.set(peer,call);return true;
    }
    if(!call||!belongs(call,viewer)||body?.id!==call.id)return false;
    if(body.action==='end'){remove(call);return true;}
    if(body.action==='accept'&&!call.active&&viewer===call.peer){
      call.active=true;call.seen[call.caller]=call.seen[call.peer]=now;call.expires=now+MAX_ACTIVE_MS;return true;
    }
    if(body.action==='ice'){
      if(!call.active)return false;
      const list=viewer===call.caller?call.callerIce:call.recipientIce;
      const item=body.candidate;
      if(!item||typeof item.candidate!=='string'||!item.candidate.startsWith('candidate:')||item.candidate.length>1000
        ||typeof item.sdpMid!=='string'||item.sdpMid.length>20
        ||!Number.isInteger(item.sdpMLineIndex)||item.sdpMLineIndex<0||item.sdpMLineIndex>1)return false;
      if(list.some(x=>x.candidate===item.candidate&&x.sdpMid===item.sdpMid))return true;
      if(list.length>=24)return false;
      list.push({candidate:item.candidate,sdpMid:item.sdpMid,sdpMLineIndex:item.sdpMLineIndex});
      return true;
    }
    const field=body.action;
    if(!call.active||!(field==='offer'&&viewer===call.caller&&!call.offer||field==='answer'&&viewer===call.peer&&call.offer&&!call.answer))return false;
    if(typeof body.sdp!=='string'||body.sdp.length<8||body.sdp.length>20_000||!body.sdp.startsWith('v=0'))return false;
    call[field]=body.sdp;call.seen[viewer]=now;return true;
  }
  return {read,action};
}
module.exports={makeDmCalls};
