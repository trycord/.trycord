const {randomUUID}=require('node:crypto');
const {createDefense,inputDefense,stepDefense,snapshotDefense}=require('../activities/relay/defense.mjs');
const rooms=new Map();
const ttl=45_000;
const maxRooms=2;
function failure(code,message){throw Object.assign(new Error(message),{code});}
function expire(now){
  for(const [channel,room] of rooms) if(now-room.touched>ttl) rooms.delete(channel);
}
function get(channelId,viewerId,now=Date.now()){
  expire(now);
  const room=rooms.get(channelId);
  if(!room) return {viewerId,session:null};
  const member=room.players.some(p=>p.id===viewerId);
  if(member){room.touched=now;if(room.match) stepDefense(room.match,now);}
  return {viewerId,session:{id:room.id,hostId:room.hostId,players:room.players.map(p=>({...p})),
    phase:room.match?.phase||'lobby',match:member&&room.match?snapshotDefense(room.match,viewerId):null}};
}
function act(channelId,viewer,body={},now=Date.now(),checkedRoster){
  expire(now);
  let room=rooms.get(channelId);
  const member=room?.players.find(p=>p.id===viewer.id);
  if(body.action==='create'){
    if(room) failure('CONFLICT','A defense session already exists.');
    if(rooms.size>=maxRooms) failure('CONFLICT','The instance has too many defense sessions.');
    room={id:randomUUID(),hostId:viewer.id,players:[{id:viewer.id,name:viewer.name}],match:null,touched:now};
    rooms.set(channelId,room);
  } else {
    if(!room || room.id!==body.lobbyId) failure('NOT_FOUND','Defense session not found.');
    if(member && room.match) stepDefense(room.match,now);
    switch(body.action){
      case 'join':
        if(!member){
          if(room.match || room.players.length>=4) failure('CONFLICT','The defense session is closed to new players.');
          room.players.push({id:viewer.id,name:viewer.name});
        }
        break;
      case 'leave':
        if(!member) failure('PERMISSION_DENIED','Join the defense session first.');
        room.players=room.players.filter(p=>p.id!==viewer.id);
        if(room.match) room.match.players=room.match.players.filter(p=>p.id!==viewer.id);
        if(!room.players.length) rooms.delete(channelId);
        else if(room.hostId===viewer.id) room.hostId=room.players[0].id;
        break;
      case 'start':
        if(room.hostId!==viewer.id) failure('PERMISSION_DENIED','Only the session host can start.');
        if(room.match) failure('CONFLICT','The defense session has already started.');
        if(!checkedRoster || checkedRoster.id!==room.id || JSON.stringify(checkedRoster.ids)!==JSON.stringify(room.players.map(p=>p.id))) failure('CONFLICT','The crew changed before launch. Review the current roster.');
        room.match=createDefense(room.players,now);
        break;
      case 'input':
        if(!member) failure('PERMISSION_DENIED','Join the defense session first.');
        if(!room.match) failure('CONFLICT','The defense session has not started.');
        inputDefense(room.match,viewer.id,body.input);
        break;
      default: failure('VALIDATION_ERROR','Unknown defense action.');
    }
    room.touched=now;
  }
  return get(channelId,viewer.id,now);
}
function roster(channelId,hostId,now=Date.now()){
  expire(now);
  const room=rooms.get(channelId);
  if(!room) failure('NOT_FOUND','Defense session not found.');
  if(room.hostId!==hostId) failure('PERMISSION_DENIED','Only the session host can start.');
  return {id:room.id,ids:room.players.map(p=>p.id)};
}
function remove(channelId,viewerId,now=Date.now()){
  const room=rooms.get(channelId);
  if(room?.players.some(p=>p.id===viewerId)) return act(channelId,{id:viewerId},{action:'leave',lobbyId:room.id},now);
}
function stopAll(){rooms.clear();}
module.exports={get,act,roster,remove,stopAll};
