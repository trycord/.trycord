import {useEffect,useRef,useState} from 'react';
import {request} from '../../platform/api';
import {Button} from '../../ui/primitives';
import './dm-call.css';

type Call={id:string;role:'caller'|'recipient';phase:'ringing'|'active';offer?:string;answer?:string;candidates?:RTCIceCandidateInit[]};
type Kind='video'|'audio';

export default function DmVideoCall({conversationId}:{conversationId:string}){
  const [available,setAvailable]=useState(false),[call,setCall]=useState<Call|null>(null);
  const [busy,setBusy]=useState(false),[note,setNote]=useState(''),[connected,setConnected]=useState(false),[mediaReady,setMediaReady]=useState(false);
  const [remoteVideo,setRemoteVideo]=useState(false);
  const [audioBlocked,setAudioBlocked]=useState(false);
  const [sending,setSending]=useState({video:false,audio:false});
  const session=useRef<Call|null>(null),peer=useRef<RTCPeerConnection|null>(null),generation=useRef(0);
  const tracks=useRef<Partial<Record<Kind,MediaStreamTrack>>>({});
  const senders=useRef<Partial<Record<Kind,RTCRtpSender>>>({});
  const remoteRef=useRef<HTMLVideoElement>(null),localRef=useRef<HTMLVideoElement>(null);
  const audioRef=useRef<HTMLAudioElement>(null);
  const remoteVideoStream=useRef<MediaStream|null>(null);
  const remoteAudioStream=useRef<MediaStream|null>(null);
  const endpoint='/api/dms/'+encodeURIComponent(conversationId)+'/call';
  const action=(act:string,id?:string,sdp?:string)=>request<{call:Call|null}>('POST',endpoint,{body:{action:act,id,sdp}});
  function playRemoteAudio(){
    const audio=audioRef.current, stream=remoteAudioStream.current;
    if(!audio||!stream?.getAudioTracks().some(track=>!track.muted&&track.readyState==='live'))return;
    if(audio.srcObject!==stream)audio.srcObject=stream;
    const epoch=generation.current;
    void audio.play().then(()=>{
      if(generation.current===epoch&&audioRef.current===audio&&audio.srcObject===stream)setAudioBlocked(false);
    }).catch(()=>{
      if(generation.current===epoch&&audioRef.current===audio&&audio.srcObject===stream)setAudioBlocked(true);
    });
  }
  function reset(){
    generation.current++;peer.current?.close();peer.current=null;senders.current={};
    for(const track of Object.values(tracks.current))track.stop();
    tracks.current={};remoteVideoStream.current=null;remoteAudioStream.current=null;
    if(audioRef.current){audioRef.current.pause();audioRef.current.srcObject=null;}
    setAudioBlocked(false);
    if(localRef.current)localRef.current.srcObject=null;
    if(remoteRef.current)remoteRef.current.srcObject=null;
    setConnected(false);setMediaReady(false);setRemoteVideo(false);setSending({video:false,audio:false});
  }
  useEffect(()=>{
    let running=true,timer:ReturnType<typeof setTimeout>;
    let negotiating=false,applied=0;
    let sendIce=Promise.resolve();
    const controller=new AbortController();
    async function poll(){
      try{
        const result=await request<{call:Call|null}>('GET',endpoint,{signal:controller.signal,cache:'no-store'});
        if(!running)return;
        setAvailable(true);
        const info=result.call;
        if(session.current?.id!==info?.id){reset();applied=0;}
        session.current=info;setCall(info);
        if(info?.phase==='active'&&!negotiating){
          if(!peer.current&&(info.role==='caller'||info.offer)){
            negotiating=true;
            const epoch=generation.current;
            try{
              const ice=await request<{iceServers:RTCIceServer[]}>('GET',endpoint+'?ice=1&id='+encodeURIComponent(info.id),{signal:controller.signal});
              if(!running||epoch!==generation.current)return;
              const pc=new RTCPeerConnection({iceServers:ice.iceServers});
              peer.current=pc;applied=0;
              pc.onicecandidate=({candidate})=>{
                if(!candidate||peer.current!==pc)return;
                sendIce=sendIce.then(async()=>{
                  if(peer.current!==pc)return;
                  await request('POST',endpoint,{signal:controller.signal,body:{action:'ice',id:info.id,candidate:candidate.toJSON()}});
                }).catch(()=>{});
              };
              pc.onconnectionstatechange=()=>{
                if(peer.current!==pc)return;
                setConnected(pc.connectionState==='connected');
                if(pc.connectionState==='failed')setNote('The connection failed. End the call and try again.');
              };
              pc.ontrack=({track})=>{
                if(peer.current!==pc)return;
                if(track.kind==='audio'){
                  (remoteAudioStream.current??=new MediaStream()).addTrack(track);
                  track.onunmute=()=>{if(peer.current===pc)playRemoteAudio();};
                  track.onended=()=>{if(peer.current===pc)setAudioBlocked(false);};
                  if(!track.muted)playRemoteAudio();
                  return;
                }
                if(track.kind!=='video')return;
                (remoteVideoStream.current??=new MediaStream()).addTrack(track);
                track.onmute=()=>{if(peer.current===pc)setRemoteVideo(false);};
                track.onended=()=>{if(peer.current===pc)setRemoteVideo(false);};
                track.onunmute=()=>{if(peer.current===pc)setRemoteVideo(true);};
                if(remoteRef.current)remoteRef.current.srcObject=remoteVideoStream.current;
              };
              if(info.role==='caller'){
                senders.current.audio=pc.addTransceiver('audio',{direction:'sendrecv'}).sender;
                senders.current.video=pc.addTransceiver('video',{direction:'sendrecv'}).sender;
                await pc.setLocalDescription(await pc.createOffer());
              }else{
                await pc.setRemoteDescription({type:'offer',sdp:info.offer});
                for(const transceiver of pc.getTransceivers()){
                  const kind=transceiver.receiver.track.kind;
                  if(kind==='audio'||kind==='video'){
                    transceiver.direction='sendrecv';senders.current[kind]=transceiver.sender;
                  }
                }
                await pc.setLocalDescription(await pc.createAnswer());
              }
              if(running&&epoch===generation.current&&pc.localDescription?.sdp){
                await action(info.role==='caller'?'offer':'answer',info.id,pc.localDescription.sdp);
                if(running&&epoch===generation.current)setMediaReady(true);
              }
            }finally{negotiating=false;}
          }else if(info.role==='caller'&&info.answer&&peer.current&&!peer.current.remoteDescription){
            await peer.current.setRemoteDescription({type:'answer',sdp:info.answer});
          }
        }
        const pc=peer.current;
        if(pc?.remoteDescription&&info?.candidates){
          while(applied<info.candidates.length){
            try{await pc.addIceCandidate(info.candidates[applied]);}
            catch{ /* Other candidates still have a chance to connect. */ }
            applied++;
          }
        }
        if(running)timer=setTimeout(poll,info?1500:5000);
      }catch(error){
        if(!running)return;
        if(typeof error==='object'&&error&&'status' in error&&error.status===404){setAvailable(false);session.current=null;setCall(null);reset();return;}
        setNote('Could not connect to the call service. Retrying…');
        timer=setTimeout(poll,5000);
      }
    }
    void poll();
    return ()=>{
      running=false;controller.abort();clearTimeout(timer);
      const old=session.current;session.current=null;
      reset();
      if(old)void action('end',old.id).catch(()=>{});
    };
  // The component is keyed by conversationId; scopes and refs stay local.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[endpoint]);
  useEffect(()=>{
    if(remoteRef.current&&remoteVideoStream.current)remoteRef.current.srcObject=remoteVideoStream.current;
    if(call?.phase==='active')playRemoteAudio();
    // Media elements can mount after ontrack, so attach received streams again here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[call?.phase]);
  async function run(act:string){
    setBusy(true);setNote('');
    try{
      const data=await action(act,call?.id);
      if(session.current?.id!==data.call?.id)reset();
      session.current=data.call;setCall(data.call);
    }catch{setNote('That call is unavailable. Try again.');}
    finally{setBusy(false);}
  }
  async function toggle(kind:Kind){
    if(tracks.current[kind]){
      const old=tracks.current[kind];
      delete tracks.current[kind];
      old.stop();
      void senders.current[kind]?.replaceTrack(null).catch(()=>{});
      setSending(flags=>({...flags,[kind]:false}));
      if(kind==='video'&&localRef.current)localRef.current.srcObject=null;
      return;
    }
    const epoch=generation.current,sender=senders.current[kind];
    if(!sender||busy)return;
    setBusy(true);setNote('');
    try{
      const stream=await navigator.mediaDevices.getUserMedia({video:kind==='video',audio:kind==='audio'});
      const track=stream.getTracks()[0];
      if(!track||generation.current!==epoch){stream.getTracks().forEach(t=>t.stop());return;}
      try{await sender.replaceTrack(track);}catch(error){track.stop();throw error;}
      if(generation.current!==epoch){track.stop();return;}
      tracks.current[kind]=track;
      if(kind==='video'&&localRef.current)localRef.current.srcObject=stream;
      setSending(flags=>({...flags,[kind]:true}));
    }catch{setNote(kind==='video'?'Camera access was unavailable.':'Microphone access was unavailable.');}
    finally{setBusy(false);}
  }
  if(!available||typeof RTCPeerConnection!=='function')return null;
  return <section aria-label="Private video call" className="tc-dm-call" data-phase={call?.phase??'idle'}>
    <div className="tc-dm-call-toolbar">
      {!call?<Button tone="quiet" disabled={busy} onClick={()=>void run('start')}>Start video call</Button>:null}
      {call?.phase==='ringing'?call.role==='recipient'?<>
        <span className="tc-dm-call-status" role="status">Incoming video call</span>
        <Button disabled={busy} onClick={()=>void run('accept')}>Accept</Button>
      </>:<span className="tc-dm-call-status" role="status">Waiting for the other person…</span>:null}
      {call?.phase==='active'?<>
        <span className="tc-dm-call-status" role="status">{connected?'Video call connected':'Connecting video call…'}</span>
        {audioBlocked?<Button tone="quiet" onClick={playRemoteAudio}>Play call audio</Button>:null}
        <Button tone="quiet" aria-pressed={sending.video} disabled={!mediaReady||busy} onClick={()=>void toggle('video')}>{sending.video?'Turn camera off':'Turn camera on'}</Button>
        <Button tone="quiet" aria-pressed={sending.audio} disabled={!mediaReady||busy} onClick={()=>void toggle('audio')}>{sending.audio?'Mute microphone':'Turn microphone on'}</Button>
      </>:null}
      {call?<Button tone="danger" disabled={busy} onClick={()=>void run('end')}>{call.phase==='ringing'&&call.role==='recipient'?'Decline':'End call'}</Button>:null}
    </div>
    <audio className="tc-dm-call-audio" ref={audioRef} aria-hidden="true" />
    {call?.phase==='active'?<div className="tc-dm-call-stage" hidden={!remoteVideo&&!sending.video}>
      <video hidden={!remoteVideo} ref={remoteRef} aria-label="Remote participant" autoPlay playsInline controls muted
        onLoadedData={event=>{if(event.currentTarget.videoWidth>0)setRemoteVideo(true);}} />
      <video hidden={!sending.video} ref={localRef} aria-label="Local camera preview" autoPlay playsInline muted />
    </div>:null}
    {note?<small className="tc-dm-call-note" role="status">{note}</small>:null}
  </section>;
}
