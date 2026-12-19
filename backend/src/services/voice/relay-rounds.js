'use strict';

const {createMatch,setInput,stepMatch,matchSnapshot}=require('./relay-match');

const PRICES=Object.freeze({sidearm:0,compact:350,carbine:550,bullpup:700,scout:950});
const START=650,CAP=2400,BUY_MS=12000,ROUND_MS=60000,INTERMISSION_MS=4500;
const WIN=600,LOSS=450,DRAW=500,MAX_ROUNDS=5;

function makeRound(series,now) {
  const match=createMatch(series.teams,now,series.map,series.motion,series.elevated,true,series.projectiles);
  match.roundTag=true; // keep the classic wallet roster, not the free-equip protocol
  for(const p of match.players.values())p.tagger='sidearm';
  match.endsAt=now+BUY_MS+ROUND_MS+1;
  series.match=match;
  series.phase='buy';
  series.phaseEndsAt=now+BUY_MS;
  series.round++;
}

function createRoundSeries(teams,now,map,motion=null,elevated=false,projectiles=null) {
  const series={teams:teams.map(team=>[...team]),map,motion,elevated,projectiles,round:0,scores:[0,0],winner:null,lastResult:null,lastAt:now};
  makeRound(series,now);
  series.wallets=new Map([...series.match.players.keys()].map(id=>[id,{credits:START,tagger:'sidearm'}]));
  return series;
}

function purchaseRoundTagger(series,id,tagger,now) {
  if(!Number.isFinite(now)||now<series.lastAt||series.phase!=='buy'||now>=series.phaseEndsAt||typeof tagger!=='string'||!Object.hasOwn(PRICES,tagger))return false;
  const wallet=series.wallets.get(id),player=series.match.players.get(id);
  if(!wallet||!player)return false;
  // Only one primary selection is retained; unused gear is refunded on swap.
  const available=wallet.credits+PRICES[wallet.tagger];
  if(PRICES[tagger]>available)return false;
  wallet.credits=available-PRICES[tagger];
  player.tagger=wallet.tagger=tagger;
  return true;
}

function setRoundInput(series,id,input) {
  if(series.phase!=='active'||!input||typeof input!=='object')return false;
  const player=series.match.players.get(id);
  if(!player||player.respawnAt!==null)return false;
  // The purchased equipment is server-owned; ordinary Team Tag permits swaps.
  const {tagger:ignored,...actions}=input;
  return setInput(series.match,id,actions);
}

function finishRound(series,now,winner,reason) {
  const match=series.match;
  match.bolts.length=0;
  if(winner!==null)series.scores[winner]++;
  for(const p of match.players.values()){
    const wallet=series.wallets.get(p.id);
    wallet.credits=Math.min(CAP,wallet.credits+(winner===null?DRAW:p.team===winner?WIN:LOSS));
    wallet.tagger='sidearm';
  }
  series.lastResult={winner,reason};
  if(series.scores.includes(3)||series.round===MAX_ROUNDS){
    series.phase='finished';
    series.winner=series.scores[0]===series.scores[1]?null:Number(series.scores[1]>series.scores[0]);
    series.phaseEndsAt=now;
  }else{
    series.phase='intermission';
    series.phaseEndsAt=now+INTERMISSION_MS;
  }
}

function tickRoundSeries(series,now) {
  if(!Number.isFinite(now)||now<=series.lastAt||series.phase==='finished')return;
  series.lastAt=now;
  if(series.phase==='buy'){
    if(now<series.phaseEndsAt)return;
    series.phase='active';series.phaseEndsAt=now+ROUND_MS;
    series.match.lastAt=now;series.match.endsAt=series.phaseEndsAt+1;
    return;
  }
  if(series.phase==='intermission'){
    if(now>=series.phaseEndsAt)makeRound(series,now);
    return;
  }
  if(now>=series.phaseEndsAt)return finishRound(series,now,null,'time');
  // Team Tag uses a scheduled respawn; keep that marker but block respawns for
  // this entire round so the existing collision and target rules stay shared.
  for(const p of series.match.players.values())if(p.respawnAt!==null)p.respawnAt=Infinity;
  stepMatch(series.match,now);
  const living=[0,0];
  for(const p of series.match.players.values()){
    if(p.respawnAt===null)living[p.team]++;
    else p.respawnAt=Infinity;
  }
  if(!living[0]||!living[1])finishRound(series,now,living[0]===living[1]?null:living[0]?0:1,'elimination');
}

function roundSnapshot(series,viewerId) {
  if(!series.wallets.has(viewerId))return null;
  const self=series.wallets.get(viewerId),match=matchSnapshot(series.match);
  return {phase:series.phase,phaseEndsAt:series.phaseEndsAt,round:series.round,scores:[...series.scores],
    winner:series.winner,lastResult:series.lastResult&&{...series.lastResult},
    credits:self.credits,tagger:self.tagger,prices:PRICES,
    match:{...match,players:match.players.map(p=>({...p,respawnAt:p.respawnAt===null?null:series.phaseEndsAt}))}};
}

module.exports={createRoundSeries,purchaseRoundTagger,setRoundInput,tickRoundSeries,roundSnapshot};
