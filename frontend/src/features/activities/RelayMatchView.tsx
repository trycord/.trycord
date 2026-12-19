import { request } from '../../platform/api';
import { relayLookDelta, relayWorldMovement } from './relayLook';
import { startClientSceneLoop } from './clientSceneLoop';
import { useRelayCombatKit, useRelayTagger } from './useRelayTagger';
import type { RelayBolt, RelayBoltImpact } from '../../../../backend/src/services/voice/relay-projectiles.mjs';
import { relayKeyAction } from './relayKeys';
import { relayEquipmentKey, nextRelayEquipment, relayCombatKey, relayCombatSlot, relayLegacyGear, RELAY_SLOTS, nextRelayCombatSlot, useRelayWheel } from './relayEquipmentKeys';
import RelayBuyMenu from './RelayBuyMenu';
import { disposeRelayWorld } from './relayWebGL';
import { RelayImpactEffects } from './relayImpactEffects';
import { advanceRelayGait, initialRelayGait, type RelayGait } from './relayLocomotion';
import { projectRelayCamera } from './relayPrediction';
import { RelayInputAcks } from './relayInputAcks';
import RelayRoundResults, { type RelayRoundResult, type RelayStanding } from './RelayRoundResults';
import { loadoutProfile, relayRangeLabel } from './relayLoadouts';
import { useEffect, useRef, useState } from 'react';
import { realtime } from '../../platform/legacy';
import RelayGameViewport, { useRelayMenu, useRelayPreference } from './RelayGameViewport';
import RelayGraphics, { useRelayResolution, useRelayGraphics } from './RelayGraphics';
import { VersusHud, RelayEquipmentHud, rechargeSegments, type MatchHud } from './RelayHud';
import RelayTouch, { RelayTouchLayout, neutralTouch, relayMoveAxes, useRelayTouch, useTouchLook } from './RelayTouch';
import { arenaScale, arenaScene, eyeHeight, pitchLimit, render, terrainHeight, type Arena } from './relayEngine';
import RelayTaggerPicker from './RelayTaggerPicker';
import { taggerName, type Tagger } from './relayModels';
import { useRelayAudio } from './relayAudio';
import RelayAudioSettings from './RelayAudioSettings';
import './relay-practice.css';

type Player = { id:string; team:number; x:number; y:number; yaw:number; pitch?:number; lift?:number; bot?:boolean; tagger?:Tagger; respawnAt:number|null };
type Snapshot = { phase:'staging'|'playing'|'finished'; endsAt:number; winner:number|null; scores:number[]; players:Player[]; arena:Arena; physics?:'enhanced'|'lightweight'; loadoutStats?:boolean; equipmentVersion?:number; projectileVersion?:number; bolts?:RelayBolt[]; boltImpacts?:RelayBoltImpact[]; standings?:RelayStanding[] };
type RoundWallet={phase:'waiting'|'buy'|'active'|'intermission'|'finished';phaseEndsAt:number;round:number;credits:number;tagger:Tagger;prices:Partial<Record<Tagger,number>>};
type Frame = {rounds?:RoundWallet;channelId:string; matchId:string; snapshot:Snapshot; tick?:number; serverTime?:number; inputAck?:number; integrity?:number; recharge?:{remainingMs:number;cycleMs:number}; reason?:string};
const recapture=()=>Date.now()*32;
const wrapAngle=(value:number)=>Math.atan2(Math.sin(value),Math.cos(value));

export default function RelayMatchView({channelId, matchId, viewerId, onClose, exitLabel='Back to Relay lobby'}:{
  channelId:string; matchId:string; viewerId:string; onClose:()=>void; exitLabel?:string;
}) {
  const node=useRef<HTMLCanvasElement>(null);
  useEffect(()=>{const surface=node.current;return ()=>{if(surface)disposeRelayWorld(surface);};},[]);
  const recent=useRef<Snapshot|null>(null);
  const rounds=useRef<RoundWallet|undefined>(undefined);
  const [wallet,setWallet]=useState<RoundWallet>();
  const [purchasePending,setPurchasePending]=useState(false);
  const [buyCollapsed,setBuyCollapsed]=useState(false);
  const [purchaseError,setPurchaseError]=useState('');
  async function buy(value:Tagger){
    if(purchasePending||wallet?.phase!=='buy')return;
    setPurchasePending(true);setPurchaseError('');
    try{await request('POST','/api/voice/channels/'+encodeURIComponent(channelId)+'/relay',
      {body:{action:'purchase',matchId,round:wallet.round,tagger:value}});}
    catch(error){setPurchaseError(error instanceof Error?error.message:'Purchase failed.');}
    finally{setPurchasePending(false);}
  }

  const angle=useRef<number|null>(null);
  const [tagger,setTagger]=useRelayTagger();
  const combat=useRelayCombatKit();
  const equipAt=useRef(-Infinity);
  const selectedTagger=useRef<Tagger>(tagger);
  const [modernKit,setModernKit]=useState(false);
  const allowed=(value:Tagger,snapshot:Snapshot|null)=>snapshot?.equipmentVersion===2||relayLegacyGear(value)?value:'carbine';
  function equip(value:Tagger){
    const previous=allowed(selectedTagger.current,recent.current);
    if(value===previous)return;
    combat.select(previous,value);
    if(playing)equipAt.current=performance.now();
    selectedTagger.current=value;setTagger(value);
  }
  const [loadoutStats,setLoadoutStats]=useState(false);
  const [projectiles,setProjectiles]=useState(false);
  const [frost,setFrost]=useState(false);
  const nextFire=useRef(0);
  const pitch=useRef(0);
  const jump=useRef(false);
  const input=useRef(new Set<string>());
  const stick=useRef(neutralTouch);
  const queued=useRef(false);
  const pulse=useRef(0);
  const sequence=useRef(recapture());
  const [mapName,setMapName]=useState('');
  const [botTeams,setBotTeams]=useState({friendly:0,opposing:0});
  const [enhanced,setEnhanced]=useState(false);
  const [energy,setEnergy]=useState<number|null>(null);
  const [integrity,setIntegrity]=useState<number|null>(null);
  const [scores,setScores]=useState<MatchHud|null>(null);
  const [result,setResult]=useState<RelayRoundResult|null>(null);
  const [respawning,setRespawning]=useState(false);
  const [disconnected,setDisconnected]=useState('');
  const [retryAvailable,setRetryAvailable]=useState(false);
  const [inputResponse,setInputResponse]=useState<number|null>(null);
  const joined=useRef(false);
  const retry=useRef<()=>void>(()=>{});
  const [retro,setRetro]=useRelayPreference('retro',false);
  const [tapToTag,setTapToTag]=useRelayPreference('tap.tag',true);
  const [leftHanded,setLeftHanded]=useRelayPreference('touch.leftHanded',false);
  const [mouseAim,setMouseAim]=useRelayPreference('pointer',true);
  const [reduced,setReduced]=useRelayPreference('motion',window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [contrast,setContrast]=useRelayPreference('contrast',false);
  const [minimap,setMinimap]=useRelayPreference('minimap',true);
  const showMap=useRef(true);showMap.current=minimap;
  const menu=useRelayMenu();
  const {setPage}=menu;
  const sound=useRelayAudio(),audio=sound.audio;
  const lessMotion=useRef(false);lessMotion.current=reduced;
  const ui=useRelayTouch();
  const playing=menu.page==='playing'&&!ui.locked;
  const canSwitch=playing&&loadoutStats&&!wallet&&!respawning&&!disconnected&&!result;
  useRelayWheel(node,canSwitch,direction=>{
    const current=allowed(selectedTagger.current,recent.current);
    equip(modernKit?combat.resolve(nextRelayCombatSlot(relayCombatSlot(current),direction)):nextRelayEquipment(current,direction));
  });
  const playingRef=useRef(false);playingRef.current=playing;
  const [quality,setQuality]=useRelayGraphics();
  const [tactileSurfaces,setTactileSurfaces]=useRelayPreference('surfaces.tactile',true);
  const surfaceLighting=useRef(tactileSurfaces);surfaceLighting.current=tactileSurfaces;
  const currentQuality=useRef(quality);currentQuality.current=quality;
  const {width,height}=useRelayResolution(node,quality);
  const touchLook=useTouchLook((dx,dy)=>{
    if(angle.current===null||!playing)return;
    const look=relayLookDelta(dx,dy,.009,'server');
    angle.current=wrapAngle(angle.current+look.yaw);
    if(enhanced)pitch.current=Math.max(-pitchLimit,Math.min(pitchLimit,pitch.current+look.pitch));
  },()=>{if(tapToTag)tag();});
  function clear(){input.current.clear();stick.current=neutralTouch;jump.current=false;queued.current=false;}
  useEffect(()=>{if(!playing)clear();},[playing]);
  useEffect(()=>{
    audio.setPlaying(playing&&!result&&!disconnected&&!scores?.waiting&&!!scores);
    return ()=>audio.setPlaying(false);
  },[audio,playing,result,disconnected,scores?.waiting,!!scores]);
  useEffect(()=>{
    const canvas=node.current, ctx=canvas?.getContext('2d',{alpha:false});
    if(!canvas||!ctx){setDisconnected('This device could not open the game canvas.');return;}
    let boltAnchor=new Map<RelayBolt['id'],RelayBolt>(),boltInterval=58;
    const impactEffects=new RelayImpactEffects();
    const heardFlight=new Set<RelayBolt['id']>(),heardImpact=new Set<RelayBoltImpact['id']>();
    const remember=(set:Set<RelayBolt['id']>,id:RelayBolt['id'])=>{
      if(set.has(id))return false;
      set.add(id);
      if(set.size>64)set.delete(set.values().next().value!);
      return true;
    };
    let priorYaw:number|null=null;
    let scene:ReturnType<typeof arenaScene>|undefined;
    const shown=new Map<string,{x:number;y:number;lift:number;gait:RelayGait;yaw:number;respawning:boolean}>();
    let closed=false,lastTick=-1,lastReadout=0,lastSnapshotAt=0,moveSince=0,moveKey='';
    const acknowledgements=new RelayInputAcks();
    const timers=new Set<number>();
    const cancelRetries=()=>{for(const t of timers)clearTimeout(t);timers.clear();};
    const later=(ms:number,fn:()=>void)=>{
      const timer=window.setTimeout(()=>{timers.delete(timer);fn();},ms);timers.add(timer);
    };
    const watch=()=>{
      if(!closed&&!joined.current&&realtime.isOpen())realtime.relayFrame('relay:watch',{channelId,matchId,terrainVersion:1});
    };
    const waitForMatch=(connectionLost:boolean)=>{
      if(closed)return;
      cancelRetries();joined.current=false;acknowledgements.reset();setInputResponse(null);
      input.current.clear();stick.current=neutralTouch;queued.current=false;jump.current=false;
      setRetryAvailable(false);
      if(connectionLost||recent.current)setDisconnected('Reconnecting to the match…');
      watch();
      for(const delay of [900,2400,4800,8500])later(delay,watch);
      later(11500,()=>{
        if(!closed&&!joined.current){setDisconnected('The match did not respond.');setRetryAvailable(true);}
      });
    };
    retry.current=()=>waitForMatch(true);
    const stopFrame=realtime.on('relay:closed',message=>{
      const frame=message as Frame;
      if(frame.channelId!==channelId||frame.matchId!==matchId)return;
      closed=true;joined.current=false;cancelRetries();setRetryAvailable(false);queued.current=false;jump.current=false;input.current.clear();stick.current=neutralTouch;setDisconnected(frame.reason || 'The match has closed.');
      if(document.pointerLockElement===canvas)document.exitPointerLock();
    });
    const dataFrame=realtime.on('relay:state',message=>{
      const frame=message as Frame;
      if(frame.channelId!==channelId||frame.matchId!==matchId||!frame.snapshot)return;
      if(closed)return;
      const tick=Number.isSafeInteger(frame.tick)?frame.tick!:null;
      if(joined.current&&tick!==null&&tick<lastTick)return;
      if(tick!==null)lastTick=tick;
      joined.current=true;cancelRetries();setDisconnected('');setRetryAvailable(false);
      if(Number.isSafeInteger(frame.inputAck)){
        sequence.current=Math.max(sequence.current,frame.inputAck!);
        const now=performance.now(),response=acknowledgements.receive(frame.inputAck!,now);
        if(response!==null&&now-lastReadout>=950){setInputResponse(response);lastReadout=now;}
      }
      if(frame.rounds){
        const previousRound=rounds.current;
        rounds.current=frame.rounds;
        if(!previousRound||previousRound.phase!==frame.rounds.phase||previousRound.round!==frame.rounds.round||
          previousRound.tagger!==frame.rounds.tagger||previousRound.credits!==frame.rounds.credits)setWallet(frame.rounds);
        if(frame.rounds.phase==='buy'&&previousRound?.phase!=='buy'){
          clear();setPurchaseError('');setBuyCollapsed(false);
          if(playingRef.current)setPage('paused');
        }
      }
      const state=frame.snapshot, previous=recent.current, receivedAt=performance.now();
      boltInterval=Math.max(24,Math.min(90,receivedAt-lastSnapshotAt));
      boltAnchor=new Map((previous?.bolts??[]).map(b=>[b.id,b]));
      lastSnapshotAt=receivedAt;recent.current=state;scene??=arenaScene(state.arena);
      setLoadoutStats(state.loadoutStats===true);
      setModernKit(state.equipmentVersion===2);
      setProjectiles(state.projectileVersion===1);
      if(previous&&playingRef.current){
        if(state.scores.some((score,i)=>score>(previous.scores[i]??0)))audio.play('relay');
        if(state.players.find(p=>p.id===viewerId)?.respawnAt!==null&&
          previous.players.find(p=>p.id===viewerId)?.respawnAt===null)audio.play('receive');
        if(state.phase==='finished'&&previous.phase!=='finished')audio.play('finish');
      }
      setMapName(state.arena.name??'');
      const viewerTeam=state.players.find(player=>player.id===viewerId)?.team;
      const bots=state.players.filter(player=>player.bot===true);
      const friendly=bots.filter(player=>player.team===viewerTeam).length;
      setBotTeams(previous=>previous.friendly===friendly&&previous.opposing===bots.length-friendly?previous:{friendly,opposing:bots.length-friendly});
      setEnhanced(state.physics==='enhanced');
      const mine=state.players.find(p=>p.id===viewerId);
      setFrost(mine?.team===1);
      if(mine&&playingRef.current){
        const listener={x:mine.x*arenaScale,z:mine.y*arenaScale,yaw:Math.PI/2-(angle.current??mine.yaw)};
        const world=(p:{x:number;y:number})=>({x:p.x*arenaScale,z:p.y*arenaScale});
        const near=(p:{x:number;y:number},max:number)=>Math.hypot(p.x-mine.x,p.y-mine.y)*arenaScale<=max;
        for(const impact of state.boltImpacts??[])if(remember(heardImpact,impact.id)&&near(impact,10))
          audio.play('impact',{source:world(impact),listener});
        for(const bolt of state.bolts??[])if(bolt.team!==mine.team&&near(bolt,3.8)&&remember(heardFlight,bolt.id))
          audio.play('flyby',{source:world(bolt),listener});
      }
      if (mine && angle.current===null) angle.current=mine.yaw;
      setRespawning(!!mine&&mine.respawnAt!==null);
      setIntegrity(mine&&Number.isInteger(frame.integrity)&&frame.integrity!>=0&&frame.integrity!<=100?frame.integrity!:null);
      setEnergy(mine&&state.phase==='playing'&&frame.recharge
        ? rechargeSegments(frame.recharge.remainingMs,frame.recharge.cycleMs) : null);
      const living = frame.rounds ? state.players.reduce<readonly [number,number]>(
        (counts,p)=>p.respawnAt!==null?counts:p.team===0?[counts[0]+1,counts[1]]:p.team===1?[counts[0],counts[1]+1]:counts,[0,0]) : undefined;
      const nextScore={
        ember:state.scores[0]??0,frost:state.scores[1]??0,
        seconds:Math.max(0,Math.ceil(((frame.rounds?.phaseEndsAt??state.endsAt)-(Number.isFinite(frame.serverTime)?frame.serverTime!:Date.now()))/1000)),
        waiting:state.phase==='staging',
        round:frame.rounds?.round,living,
      };
      setScores(prev=>prev&&prev.ember===nextScore.ember&&prev.frost===nextScore.frost&&
        prev.seconds===nextScore.seconds&&prev.waiting===nextScore.waiting&&prev.round===nextScore.round&&
        prev.living?.[0]===nextScore.living?.[0]&&prev.living?.[1]===nextScore.living?.[1]?prev:nextScore);
      if(state.phase==='finished'){
        setResult({kind:'versus',mapName:state.arena.name,ember:nextScore.ember,frost:nextScore.frost,
          winner:state.winner===null?'draw':state.winner===0?'ember':state.winner===1?'frost':null,secondsLeft:nextScore.seconds,standings:state.standings});
        setPage('results');
        if(document.pointerLockElement===canvas)document.exitPointerLock();
      }
    });
    const status=realtime.on('status',value=>{
      if(closed)return;
      if(value==='online'||value==='offline')waitForMatch(true);
    });
    waitForMatch(false);
    let lastInput=0;
    const interval=window.setInterval(()=>{
      const keys=input.current,m=recent.current;
      if(closed||!joined.current||!m||m.phase!=='playing'||angle.current===null||!realtime.isOpen())return;
      const at=performance.now();
      if((m.physics!=='enhanced'||lastTick<0) && at-lastInput<160)return;
      lastInput=at;
      const active=document.activeElement===canvas && document.visibilityState==='visible' && playingRef.current;
      const yaw=angle.current;
      const {forward,right}=active?relayMoveAxes(keys,stick.current):neutralTouch;
      const {x,y}=relayWorldMovement(yaw,forward,right);
      const seq=++sequence.current;
      acknowledgements.mark(seq,at);
      const selection=allowed(selectedTagger.current,m);
      realtime.relayFrame('relay:input',{channelId,matchId,seq,x,y,yaw,tag:active&&queued.current,
        ...(!rounds.current&&m.loadoutStats&&m.players.find(player=>player.id===viewerId)?.tagger!==selection?{tagger:selection}:{}),
        ...(m.physics==='enhanced'?{pitch:pitch.current,jump:active&&jump.current}:{})});
      jump.current=false;
      queued.current=false;
    },85);
    const sceneLoop=startClientSceneLoop(canvas,({elapsedMs})=>{
      const at=performance.now();
      const m=recent.current,mine=m?.players.find(p=>p.id===viewerId),dt=Math.min(.04,(elapsedMs??0)/1000);
      if(!closed&&mine&&m&&scene&&angle.current!==null){
        if(playingRef.current){
          const k=input.current;
          angle.current=wrapAngle(angle.current+(Number(k.has('arrowleft'))-Number(k.has('arrowright')))*dt*1.65);
          if(m.physics==='enhanced') pitch.current=Math.max(-pitchLimit,Math.min(pitchLimit,
            pitch.current+(Number(k.has('arrowup'))-Number(k.has('arrowdown')))*dt*1.65));
        }
        let closeCue: { sound:'landing'|'step'; x:number; z:number; distance:number; local:boolean } | undefined;
        const visual=m.players.map(p=>{
          const old=shown.get(p.id);
          // Smooth the received positions visually. The server still owns all
          // movement and tags. A large correction (respawn) snaps immediately.
          const k=1-Math.exp(-dt*20);
          const respawning=p.respawnAt!==null;
          const reset=!old||old.respawning!==respawning||Math.hypot(p.x-old.x,p.y-old.y)>=88;
          const next=!reset&&old
            ? {x:old.x+(p.x-old.x)*k,y:old.y+(p.y-old.y)*k,lift:old.lift+((p.lift??0)-old.lift)*k}:{x:p.x,y:p.y,lift:p.lift??0};
          const yaw=old&&!reset?wrapAngle(old.yaw+k*wrapAngle(p.yaw-old.yaw)):p.yaw;
          const air=(p.lift??0)>terrainHeight(m.arena.relief,p.x,p.y)+2;
          const animation=advanceRelayGait(old?.gait??initialRelayGait,(next.x-(old?.x??next.x))*arenaScale,
            (next.y-(old?.y??next.y))*arenaScale,Math.PI/2-yaw,dt,air,reset||respawning);
          if(playingRef.current&&(animation.landed||animation.planted)){
            const sound=animation.landed?'landing':'step';
            const local=p.id===viewerId, distance=local?0:Math.hypot(next.x-mine.x,next.y-mine.y)*arenaScale;
            if(distance<7&&(!closeCue||distance<closeCue.distance)){
              closeCue={sound,x:next.x*arenaScale,z:next.y*arenaScale,distance,local};
            }
          }
          shown.set(p.id,{...next,gait:animation.gait,yaw,respawning});
          return {...p,...next,pose:animation.pose,yaw};
        });
        if(closeCue){
          const {sound,x,z,local}=closeCue;
          audio.play(sound,local?undefined:{source:{x,z},
            listener:{x:mine.x*arenaScale,z:mine.y*arenaScale,yaw:Math.PI/2-angle.current}});
        }
        const camera=visual.find(p=>p.id===viewerId)??mine;
        const speed=Math.hypot(mine.x-camera.x,mine.y-camera.y);
        const canProject=m.physics==='lightweight'&&lastTick>=0&&joined.current&&mine.respawnAt===null&&playingRef.current&&document.activeElement===canvas;
        const motion=relayMoveAxes(input.current,stick.current);
        const {forward,right}=canProject?motion:neutralTouch;
        const key=Math.sign(forward)+':'+Math.sign(right);
        if(key!==moveKey){moveKey=key;moveSince=at;}
        const motionYaw=angle.current;
        const projectedMotion=relayWorldMovement(motionYaw,forward,right);
        const cameraView=forward||right?projectRelayCamera(m.arena,camera.x,camera.y,
          projectedMotion.x,projectedMotion.y,
          Math.min(at-lastSnapshotAt,at-moveSince)/1000):camera;
        const turn=priorYaw===null?0:Math.max(-1,Math.min(1,wrapAngle(priorYaw-angle.current)/Math.max(.008,dt)/5));
        priorYaw=angle.current;
        // Interpolate only inside authoritative snapshots; never draw a
        // predicted projectile beyond the cover detonation or hit.
        const alpha=Math.min(1,Math.max(0,(at-lastSnapshotAt)/boltInterval));
        const bolts=(m.bolts??[]).map(b=>{
          const old=boltAnchor.get(b.id)??b.origin;
          return old?{...b,x:old.x+(b.x-old.x)*alpha,y:old.y+(b.y-old.y)*alpha,z:old.z+(b.z-old.z)*alpha}:b;
        });
        render(ctx,{arena:m.arena,bolts,anchoredLens:m.projectileVersion===1,impactEffects,boltImpacts:at-lastSnapshotAt<160?m.boltImpacts:undefined,player:{x:cameraView.x*arenaScale,y:(eyeHeight+(camera.lift??0))*arenaScale,z:cameraView.y*arenaScale},yaw:Math.PI/2-angle.current,
          pitch:m.physics==='enhanced'?pitch.current:0,
          taggerMotion:{timeMs:at,swapAgeMs:at-equipAt.current,move:Math.min(1,speed/9),strafe:motion.right,turn,reducedMotion:lessMotion.current},
          tagger:rounds.current?(mine.tagger??'sidearm'):m.loadoutStats?allowed(selectedTagger.current,m):'carbine',quality:currentQuality.current,tactileSurfaces:surfaceLighting.current,frost:mine.team===1,hideTagger:mine.respawnAt!==null,hideMinimap:!showMap.current,suppressFlash:lessMotion.current,preview:!playingRef.current,
          targets:visual.filter(p=>p.id!==viewerId).map(p=>({key:p.id,x:p.x*arenaScale,y:(eyeHeight+(p.lift??0))*arenaScale,z:p.y*arenaScale,hit:p.respawnAt!==null,frost:p.team===1,modelYaw:Math.PI/2-p.yaw,tagger:p.tagger,emitterPitch:m.projectileVersion===1?p.pitch??0:undefined,pose:lessMotion.current?undefined:p.pose})),
          state:m.phase==='playing'?'playing':'ended',remaining:0,pulse:lessMotion.current?0:Math.max(0,(pulse.current-at)/1000)},canvas.width,canvas.height,scene);
      }
      return !closed;
    },()=>{
      clear();shown.clear();priorYaw=null;moveSince=0;moveKey='';
    });
    return ()=>{
      closed=true;joined.current=false;cancelRetries();retry.current=()=>{};clearInterval(interval);sceneLoop.dispose();
      stopFrame();dataFrame();status();
      realtime.relayFrame('relay:leave',{channelId,matchId});
      if(document.pointerLockElement===canvas)document.exitPointerLock();
    };
  },[channelId,matchId,viewerId,audio,setPage]);
  function tag() {
    const m=recent.current;
    const now=performance.now();
    if(joined.current&&now>=nextFire.current&&now-equipAt.current>=145&&playing&&m?.phase==='playing' && m.players.find(p=>p.id===viewerId)?.respawnAt===null) {
      queued.current=true;pulse.current=now+190;
      nextFire.current=now+loadoutProfile(rounds.current?m.players.find(p=>p.id===viewerId)?.tagger:m.loadoutStats?allowed(selectedTagger.current,m):undefined).cycleMs;audio.play('tag');
    }
  }
  const equipped=wallet?(recent.current?.players.find(p=>p.id===viewerId)?.tagger??'sidearm'):loadoutStats?allowed(tagger,recent.current):'carbine';
  return <RelayGameViewport title={mapName ? `Relay · ${mapName}` : wallet?'Relay · Round Tag':'Relay · Team Tag'} mode={wallet?'Round Tag':'Team Tag'} menu={menu} canvas={node}
    landscape={ui.locked} touch={ui.touch} retro={retro} mouseAim={mouseAim} reducedMotion={reduced} highContrast={contrast}
    onPlay={()=>audio.unlock()} onResume={()=>audio.unlock()} onExit={onClose} hud={<VersusHud score={scores}/>} equipment={scores&&!scores.waiting&&!disconnected?<RelayEquipmentHud name={taggerName[equipped]} range={relayRangeLabel(recent.current?.loadoutStats?equipped:undefined)}
      support={botTeams.friendly||botTeams.opposing?`${botTeams.friendly} ally AI · ${botTeams.opposing} rival AI`:undefined}
      integrity={integrity??(recent.current?.players.some(player=>player.id===viewerId)?(respawning?'down':'intact'):null)}
      energy={energy} credits={wallet?.credits} kit={!wallet&&modernKit?combat.kit:undefined} active={equipped} onPick={ui.touch&&canSwitch?equip:undefined}/>:null} disabled={!!result}
    results={result?()=> <RelayRoundResults result={result} onExit={onClose} exitLabel={exitLabel}/>:undefined}
    onGameKey={key=>{
      if(key!=='b'||wallet?.phase!=='buy'||ui.locked||disconnected)return false;
      setBuyCollapsed(value=>!value);return true;
    }}
    overlay={wallet?.phase==='buy'&&!ui.locked&&!disconnected?<RelayBuyMenu key={wallet.round} round={wallet.round}
      seconds={scores?.seconds??0} credits={wallet.credits} equipped={wallet.tagger} prices={wallet.prices}
      pending={purchasePending} error={purchaseError} buy={value=>void buy(value)} collapsed={buyCollapsed} frost={frost}
      onToggle={()=>setBuyCollapsed(value=>!value)} onLeave={onClose}/>:null}
    notice={disconnected||respawning||wallet?.phase==='intermission'||wallet?.phase==='waiting'?<div className="tc-relay-connection">
      <span role="status">{disconnected||(wallet?.phase==='waiting'?'Waiting for all players to enter.':wallet?.phase==='intermission'?'Next round shortly.':wallet?'Out for this round.':'Respawning…')}</span>
      {retryAvailable?<button type="button" className="tc-game-menu-action" onClick={()=>retry.current()}>Retry connection</button>:null}
    </div>:null}
    loadout={wallet?<p>Choose and purchase gear during the next buy window.</p>:<><RelayTaggerPicker value={equipped} available={modernKit?undefined:RELAY_SLOTS} useStats={loadoutStats} showDamage={integrity!==null} frost={frost} projectiles={projectiles} onChange={equip}/>
      {!loadoutStats?<p className="tb-muted">This match uses identical weapon stats.</p>:null}</>}
    settings={[
      {label:'Graphics',content:<><RelayGraphics value={quality} onChange={setQuality}/>
        <label className="tc-game-setting-toggle"><input type="checkbox" checked={tactileSurfaces}
          onChange={event=>setTactileSurfaces(event.currentTarget.checked)}/> Detailed surface lighting (High / Ultra)</label>
        <label className="tc-game-setting-toggle"><input type="checkbox" checked={retro} onChange={event=>setRetro(event.currentTarget.checked)}/> Retro filter</label></>},
      {label:'Controls',content:<><label className="tc-game-setting-toggle"><input type="checkbox" checked={mouseAim} onChange={event=>setMouseAim(event.currentTarget.checked)}/> Capture mouse on Play or Resume</label>
        {ui.touch?<><label className="tc-game-setting-toggle"><input type="checkbox" checked={tapToTag}
          onChange={event=>setTapToTag(event.currentTarget.checked)}/> Tap the arena to fire</label>
        <RelayTouchLayout leftHanded={leftHanded} onChange={setLeftHanded}/></>:null}</> },
      {label:'Audio',content:<RelayAudioSettings sound={sound}/>},
      {label:'Connection',content:<p className="tb-muted">{inputResponse===null?'No input response measured yet.':`Input response: ${inputResponse} ms (includes the server update interval).`}</p>},
      {label:'Interface',content:<label className="tc-game-setting-toggle"><input type="checkbox" checked={minimap} onChange={event=>setMinimap(event.currentTarget.checked)}/> Show minimap</label>},
      {label:'Accessibility',content:<><label className="tc-game-setting-toggle"><input type="checkbox" checked={reduced} onChange={event=>setReduced(event.currentTarget.checked)}/> Reduce visual motion</label>
        <label className="tc-game-setting-toggle"><input type="checkbox" checked={contrast} onChange={event=>setContrast(event.currentTarget.checked)}/> Stronger HUD contrast</label></>},
    ]}
    help={<dl className="tc-game-help"><dt>Move</dt><dd>WASD or drag the thumbstick</dd><dt>Aim</dt><dd>Arrow keys, captured mouse, or drag</dd>
      <dt>Fire</dt><dd>F, Enter, click, or the Fire button</dd>{enhanced?<><dt>Jump</dt><dd>Space or Jump</dd></>:null}
      {wallet?<><dt>Buy gear</dt><dd>B opens or closes the buy menu before the round. Preview with 1–5 or the wheel, then confirm.</dd></>:<><dt>Switch gear</dt><dd>{modernKit?'1 primary · 2 sidearm · 3 melee · Q previous · scroll to cycle':'Scroll or press 1–5 while playing.'}</dd></>}
      <dt>Menu</dt><dd>Escape or tap Menu. The match keeps running.</dd></dl>}
    controls={playing&&ui.touch&&!result&&!disconnected&&!respawning?<RelayTouch leftHanded={leftHanded} move={next=>{if(next.right||next.forward)node.current?.focus({preventScroll:true});stick.current=next;}} tag={()=>{node.current?.focus({preventScroll:true});tag();}}
      jump={enhanced?()=>{node.current?.focus({preventScroll:true});jump.current=true;}:undefined}/>:null}
    stage={<canvas aria-label="Versus field" width={width} height={height} ref={node} tabIndex={playing?0:-1}
      onBlur={clear} onPointerMove={touchLook.onPointerMove} onLostPointerCapture={touchLook.onLostPointerCapture}
      onPointerUp={touchLook.onPointerUp} onPointerCancel={touchLook.onPointerCancel} onPointerLeave={touchLook.onPointerLeave}
      onPointerDown={event=>{if(playing&&!touchLook.onPointerDown(event)&&event.pointerType==='mouse'&&event.button===0){node.current?.focus();tag();}}}
      onMouseMove={event=>{
        if(!playing||document.pointerLockElement!==node.current||angle.current===null)return;
        const look=relayLookDelta(event.movementX,event.movementY,.006,'server');
        angle.current=wrapAngle(angle.current+look.yaw);
        if(enhanced)pitch.current=Math.max(-pitchLimit,Math.min(pitchLimit,pitch.current+look.pitch));
      }}
      onKeyDown={event=>{
        if(!playing||event.altKey||event.metaKey||event.ctrlKey)return;
        const key=event.key.toLowerCase();
        const slot=canSwitch&&modernKit?relayCombatKey(key):undefined;
        const legacy=canSwitch&&!modernKit?relayEquipmentKey(key):undefined;
        if(slot||legacy){event.preventDefault();if(!event.repeat)equip(slot?combat.resolve(slot):legacy!);return;}
        const action=relayKeyAction(key,enhanced);
        if(!action)return;
        event.preventDefault();
        if(action==='move')input.current.add(key);
        else if(!event.repeat){
          if(action==='jump')jump.current=true;
          else tag();
        }
      }} onKeyUp={event=>input.current.delete(event.key.toLowerCase())}/>}/>;
}
