const assert = require('node:assert/strict');
const path = require('node:path');
const { performance } = require('node:perf_hooks');
const { profileRelay } = require('./relay-profile.cjs');
const { chromium } = require(process.env.QA_PLAYWRIGHT||'playwright-core');
const project = path.resolve(__dirname,'../../..');
const olderBackend=process.env.RELAY_LEGACY_CHECKOUT;
const { startInstance, registerUser } = require(path.resolve(olderBackend||project,'backend/tests/helpers/instance'));

const until = async (check, name, timeout=10000) => {
  const end=Date.now()+timeout;
  do { if(check()) return; await new Promise(resolve=>setTimeout(resolve,80)); } while(Date.now()<end);
  throw new Error('Timed out: '+name);
};
(async()=>{
  const profiling=process.env.RELAY_PROFILE==='1';
  const rounds=process.env.RELAY_ROUNDS==='1';
  const mouseLook=process.env.RELAY_LOOK==='1';
  const teamSize=Number(process.env.RELAY_TEAM_SIZE||1);
  assert.ok(Number.isInteger(teamSize)&&teamSize>=1&&teamSize<=5);
  assert.ok(teamSize===1||(!olderBackend&&profiling),'larger rosters use the current backend profiling mode');
  const captureOperative=process.env.RELAY_OPERATIVE_CAPTURE==='1';
  const large=process.env.RELAY_LARGE==='1',mapId=captureOperative?'ember-yard':large?'meridian-array':'signal-ring',
    mapName=captureOperative?'Ember Yard':large?'Meridian Array':'Signal Ring';
  const electedBot=process.env.RELAY_BOT==='1';
  const reconnect=Boolean(olderBackend)||process.env.RELAY_RECONNECT==='1';
  const elevated=process.env.RELAY_ELEVATED==='1';
  const policy=reconnect||elevated||mouseLook||process.env.RELAY_PHYSICS==='enhanced'?'enhanced':'lightweight';
  const port=Number(process.env.QA_PORT||10074), origin='http://127.0.0.1:'+port;
  const instance=await startInstance({port,env:{TRYCORD_APP_MOUNT:'/app',TRYCORD_CLIENT_DIR:path.join(project,'frontend/dist'),
    TRYCORD_PUBLIC_URL:origin,TRYCORD_API_URL:origin,VOICE_VIDEO_ENABLED:'on',VOICE_VIDEO_PROVIDER:'mesh',
    TRYCORD_TURN_PORT:String(port+4000),ADMIN_USERNAMES:'fixture_versus'}});
  let browser;
  try {
    const owner=await registerUser(instance,'fixture_versus');
    const peer=await registerUser(instance,'fixture_frost');
    const server=await owner.post('/api/servers',{name:'Relay Browser QA'});
    assert.ok(server.data.serverId);
    assert.ok((await peer.post('/api/servers/join/'+server.data.joinCode,{})).status<300);
    const channel=await owner.post('/api/servers/'+server.data.serverId+'/channels',{name:'Arena',type:'voice'});
    assert.ok(channel.data.id);
    const channelUrl=origin+'/app/server/'+server.data.serverId+'/channel/'+channel.data.id;
    browser=await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--no-sandbox',...(process.env.RELAY_RENDERER==='webgl2'?['--enable-unsafe-swiftshader','--use-angle=swiftshader']:process.env.RELAY_RENDERER==='canvas2d'?['--disable-webgl']:[]),'--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']});
    async function open(account) {
      const ctx=await browser.newContext({viewport:{width:1440,height:900},serviceWorkers:'block'});
      await ctx.route(u=>u.origin!==origin,r=>r.abort('blockedbyclient'));
      await ctx.routeWebSocket(u=>u.origin!==origin.replace('http:','ws:'),s=>s.close());
      await ctx.addInitScript(({origin,token,mouseLook,captureOperative})=>{
        localStorage.setItem('trycord.backendUrl',origin);localStorage.setItem('trycord.token.'+origin,token);
        if(mouseLook)localStorage.removeItem('trycord.relay.pointer');
        if(captureOperative){
          localStorage.setItem('trycord.relay.graphics','ultra');
          localStorage.setItem('trycord.relay.pointer','off');
          localStorage.setItem('trycord.relay.retro','off');
        }
      },{origin,token:account.token,mouseLook,captureOperative});
      if(reconnect||teamSize>1)await ctx.addInitScript(()=>{
        const sockets=[];
        window.WebSocket=class extends WebSocket{constructor(...args){super(...args);sockets.push(this);}};
        window.__relayDropSocket=()=>{
          const socket=sockets.findLast(ws=>ws.readyState===1);
          if(socket)socket.close(4000,'disposable QA disconnect');
        };
      });
      const page=await ctx.newPage();page.setDefaultTimeout(7500);
      const result={page,ctx,account,frame:null,errors:[],traffic:[],bolts:[]};
      const listen=tab=>{tab.on('pageerror',e=>result.errors.push(e.message));
      tab.on('websocket',ws=>{
        const log=(direction,payload)=>{if(profiling)result.traffic.push({direction,bytes:Buffer.byteLength(payload),at:performance.now()});};
        ws.on('framereceived',({payload})=>{
          try { const frame=JSON.parse(payload); if(frame.type==='relay:state'){
            if(large&&frame.snapshot?.bolts?.length)result.bolts.push(...frame.snapshot.bolts);
            result.wallet=frame.rounds;result.frame=frame.snapshot;result.tick=frame.tick;result.ack=frame.inputAck;log('down',payload);
          } } catch {}
        });
        if(profiling||mouseLook||process.env.RELAY_SCENE_VISIBILITY==='1')ws.on('framesent',({payload})=>{
          try { const message=JSON.parse(payload); if(message.type==='relay:input'){result.input=message.data??message;log('up',payload);} } catch {}
        });
      });};
      listen(page);ctx.on('page',listen);
      return result;
    }
    const a=await open(owner),b=await open(peer);
    const flags=a.page.waitForResponse(r=>new URL(r.url()).pathname==='/api/voice/activities');
    await a.page.goto(channelUrl);
    assert.equal((await (await flags).json()).relayVersus,false);
    assert.equal(await a.page.getByRole('button',{name:'Activities',exact:true}).count(),0);
    const save=await owner.put('/api/admin/settings',{'activities.relayVersus':true,'activities.relayMaxTeamSize':5,'activities.relayPhysics':policy,...(!olderBackend?{'activities.relayElevatedArenas':elevated}:{})});
    assert.equal(save.status,200,JSON.stringify(save.data));
    if(electedBot){
      assert.equal((await owner.put('/api/admin/settings',{'activities.relayQuickPlay':true,'activities.relayBotFallback':true})).status,200);
      await a.page.goto(origin+'/app/home/relay');
      await a.page.getByRole('button',{name:'Find opponent'}).click();
      await a.page.getByText('Looking for a human opponent…').waitFor();
      await a.page.getByRole('button',{name:'Enter training match'}).click({timeout:22500});
      await a.page.getByRole('button',{name:'Play',exact:true}).click();
      await until(()=>a.frame?.phase==='playing'&&a.frame.players.some(p=>p.bot===true),'checked in to the labeled bot match');
      const opponent=()=>a.frame.players.find(p=>p.bot===true);
      assert.ok(opponent().id.startsWith('opponent-'));
      const before=opponent().x+':'+opponent().y;
      await until(()=>opponent().x+':'+opponent().y!==before,'server-simulated bot moves');
      if(process.env.RELAY_FINISH==='1'){
        await until(()=>a.frame?.phase==='finished','the actual bot match ends',110000);
        const snapshot=a.frame;
        const heading=a.page.locator('[data-relay-results-heading]');
        await heading.waitFor();
        await a.page.waitForFunction(()=>document.activeElement?.hasAttribute('data-relay-results-heading'));
        const title=snapshot.winner===0?'Ember wins':snapshot.winner===1?'Frost wins':'Draw';
        assert.equal(await heading.textContent(),title);
        assert.equal(await heading.evaluate(node=>document.getElementById(node.getAttribute('aria-describedby'))?.textContent),
          `Final score: Ember ${snapshot.scores[0]}, Frost ${snapshot.scores[1]}.`);
        await a.page.keyboard.press('Tab');
        assert.equal(await a.page.evaluate(()=>document.activeElement?.hasAttribute('data-relay-results-exit')),true);
        console.log('PASS completed bot match focuses the server-selected winner and exposes both final scores.');
      }
      assert.deepEqual(a.errors,[]);
      console.log('PASS Quick Play waits for a human, offers an explicitly labeled training bot, and the server simulates its movement.');
      return;
    }
    if(process.env.RELAY_QUICK==='1'){
      assert.equal((await owner.put('/api/admin/settings',{'activities.relayQuickPlay':true})).status,200);
      for(const actor of [a,b]){
        await actor.page.goto(origin+'/app/home/activities');
        await actor.page.getByRole('link',{name:'Open Quick Play'}).click();
        await actor.page.getByRole('button',{name:'Find opponent'}).click();
      }
      for(const actor of [a,b]){
        await actor.page.getByRole('button',{name:'Enter match'}).click();
        await actor.page.getByRole('button',{name:'Play',exact:true}).click();
      }
      await until(()=>a.frame?.phase==='playing'&&b.frame?.phase==='playing','both Quick Play players are checked in');
      for(const actor of [a,b]){
        assert.ok(actor.frame.players.some(p=>p.id===actor.account.user.id));
        assert.ok(actor.frame.players.some(p=>p.id.startsWith('opponent-')));
      }
      assert.equal(a.frame.arena.id,b.frame.arena.id);
      if(process.env.RELAY_ART)await a.page.getByRole('region',{name:/Relay ·/}).screenshot({path:process.env.RELAY_ART});
      console.log('PASS Quick Play launched from Activities, opted-in players paired and only see anonymous opponents.');
      return;
    }
    async function lobby(actor) {
      await actor.page.goto(channelUrl);
      await actor.page.getByRole('button',{name:'Activities',exact:true}).click();
      await actor.page.getByRole('button',{name:'Open Relay'}).click();
      const relay=actor.page.getByRole('region',{name:'Relay',exact:true});
      await relay.getByRole('button',{name:'Private Lobbies',exact:true}).click();
      assert.equal(actor.page.url(),channelUrl);
      assert.equal(actor.ctx.pages().length,1);
      return relay.getByRole('region',{name:'Relay Versus',exact:true});
    }
    if(process.env.RELAY_PRIVATE_BOTS==='1'){
      assert.ok(!olderBackend);
      const admin=await owner.put('/api/admin/settings',{'activities.relayLobbyBots':true,'activities.relayPractice':true,'activities.relayQuickPlay':true});
      assert.equal(admin.status,200,JSON.stringify(admin.data));
      await a.page.goto(origin+'/app/admin/settings?area=features');
      await a.page.getByText('Relay private lobby bots',{exact:true}).waitFor({state:'attached'});
      const room=await lobby(a);
      const relay=a.page.getByRole('region',{name:'Relay',exact:true});
      await room.getByRole('button',{name:'Back to Relay menu'}).click();
      await relay.getByRole('button',{name:'Play Practice',exact:true}).waitFor();
      await relay.getByRole('button',{name:'Quick Play',exact:true}).waitFor();
      await relay.getByRole('button',{name:'Loadout',exact:true}).waitFor();
      await relay.getByRole('button',{name:'Settings',exact:true}).waitFor();
      if(process.env.RELAY_ART)await relay.screenshot({path:process.env.RELAY_ART.replace('.png','-main.png')});
      await relay.getByRole('button',{name:'Private Lobbies',exact:true}).click();
      assert.equal(await room.locator('xpath=ancestor::section[@data-game-viewport]').count(),1);
      await room.getByRole('combobox',{name:'Players per team'}).selectOption('5');
      await room.getByRole('combobox',{name:'Map',exact:true}).selectOption('meridian-array');
      await room.getByRole('button',{name:'Create lobby'}).click();
      await room.getByRole('combobox',{name:'Time limit'}).selectOption('60');
      await room.getByRole('combobox',{name:'Score limit'}).selectOption('6');
      await room.getByRole('button',{name:'Save Team Tag rules'}).click();
      await room.getByText('Team Tag: first to 6 · 60s limit',{exact:true}).waitFor();
      const difficulty=room.getByRole('combobox',{name:'Bot difficulty'});
      await difficulty.waitFor();
      assert.deepEqual(await difficulty.locator('option').allTextContents(),['Recruit','Regular','Veteran','Elite','Master','Adaptive']);
      await difficulty.selectOption('veteran');
      await room.getByRole('button',{name:'Fill with bots and lock'}).click();
      await room.getByText('Bot difficulty: Veteran',{exact:true}).waitFor();
      await room.getByText('Teams locked with bots',{exact:true}).waitFor();
      assert.equal(await room.getByText('Training bot',{exact:true}).count(),9);
      if(process.env.RELAY_ART)await room.screenshot({path:process.env.RELAY_ART.replace('.png','-lobby.png')});
      await room.getByRole('button',{name:'Start match'}).click();
      await room.getByRole('button',{name:'Enter match'}).click();
      const game=a.page.getByRole('region',{name:'Relay · Meridian Array'});
      await game.getByRole('button',{name:'Play',exact:true}).click();
      if(process.env.RELAY_RENDERER)await a.page.waitForFunction(mode=>
        document.querySelector('canvas[aria-label="Versus field"]')?.dataset.renderer===mode,process.env.RELAY_RENDERER);
      await until(()=>a.frame?.phase==='playing'&&a.frame.players.length===10,'one person and nine training bots in a 5v5');
      const bots=a.frame.players.filter(p=>p.bot===true);assert.equal(bots.length,9);
      const viewer=a.frame.players.find(p=>p.id===owner.user.id);
      assert.equal(bots.filter(p=>p.team===viewer.team).length,4);
      await game.getByText('4 ally AI · 5 rival AI',{exact:true}).waitFor();
      await until(()=>a.frame.players.some(p=>p.bot&&bots.some(q=>q.id===p.id&&Math.hypot(p.x-q.x,p.y-q.y)>12)),'server-owned training bots move on Meridian Array');
      await until(()=>a.frame.scores.some(score=>score>0),'bots can score using authoritative gameplay',24000);
      if(process.env.RELAY_FINISH==='1'){
        await until(()=>a.frame?.phase==='finished','5v5 training match reaches the authoritative result',100000);
        assert.ok(a.frame.scores.every(score=>score>0),'both teams scored');
        assert.equal(Math.max(...a.frame.scores),6,'the customized score cap ended the match');
        assert.equal(a.frame.standings.filter(row=>row.bot).length,9);
        for(const [team,score] of a.frame.scores.entries()){
          assert.equal(a.frame.standings.filter(row=>row.team===team).reduce((sum,row)=>sum+row.eliminations,0),score);
        }
        const scoreboard=game.getByRole('table',{name:'Match scoreboard'});
        await scoreboard.waitFor();
        assert.equal(await scoreboard.getByRole('row').count(),11);
        assert.equal(await scoreboard.getByRole('rowheader',{name:/^AI /}).count(),9);
        assert.equal(await scoreboard.getByRole('rowheader',{name:/^You\s*Ember$/}).count(),1);
      }
      assert.deepEqual(a.errors,[]);
      if(process.env.RELAY_ART)await a.page.screenshot({path:process.env.RELAY_ART,timeout:20000,animations:'disabled'});
      console.log('PASS the host fills a private 5v5 with nine labeled, moving training bots and the simulation awards a real score.');
      return;
    }
    const la=await lobby(a);
    await la.getByText(/more modes are coming soon/).waitFor();
    await la.getByRole('combobox',{name:'Players per team'}).getByRole('option',{name:'5 vs 5'}).waitFor({state:'attached'});
    await la.getByRole('combobox',{name:'Players per team'}).selectOption(String(teamSize));
    await la.getByRole('combobox',{name:'Map',exact:true}).selectOption(mapId);
    await la.getByRole('button',{name:'Create lobby'}).click();
    await la.getByText(new RegExp(`Waiting for players|${teamSize} vs ${teamSize} · Open`)).waitFor();
    const lb=await lobby(b);
    await lb.getByText(mapName,{exact:true}).waitFor();
    await lb.getByRole('button',{name:'Join lobby'}).click();
    await lb.getByRole('button',{name:'Leave lobby'}).waitFor();
    const seats=[{actor:a,lobby:la},{actor:b,lobby:lb}];
    for(let i=2;i<teamSize*2;i++){
      const account=await registerUser(instance,'fixture_relay_'+i);
      assert.ok((await account.post('/api/servers/join/'+server.data.joinCode,{})).status<300);
      const actor=await open(account), view=await lobby(actor);
      await view.getByRole('button',{name:'Join lobby'}).click();
      await view.getByRole('button',{name:'Leave lobby'}).waitFor();
      seats.push({actor,lobby:view});
    }
    await la.getByRole('button',{name:'Refresh lobby'}).click();
    await la.getByRole('button',{name:'Lock teams'}).click();
    if(rounds){
      const endpoint='/api/voice/channels/'+channel.data.id+'/relay';
      const room=await owner.get(endpoint);
      const start={action:'start',mode:'rounds',lobbyId:room.data.lobby.id,terrainVersion:1};
      assert.equal((await owner.post(endpoint,start)).status,403);
      assert.equal((await owner.put('/api/admin/settings',{'activities.relayRounds':true})).status,200);
      assert.equal((await peer.post(endpoint,start)).status,403);
      await la.getByRole('button',{name:'Refresh lobby'}).click();
      await la.getByRole('button',{name:'Start Round Tag'}).click();
      await lb.getByRole('button',{name:'Refresh lobby'}).click();
      await la.getByRole('button',{name:'Enter match'}).click();
      await lb.getByRole('button',{name:'Enter match'}).click();
      const buy=a.page.getByRole('region',{name:'Round Tag buy menu'});
      await buy.getByRole('heading',{name:'Buy gear',exact:true}).waitFor();
      await a.page.keyboard.press('b');
      await buy.getByRole('button',{name:/Open buy menu/}).waitFor();
      await a.page.keyboard.press('b');
      await buy.getByRole('heading',{name:'Buy gear',exact:true}).waitFor();
      const catalog=buy.locator('.tc-tactical-catalog');
      await catalog.hover();
      await a.page.mouse.wheel(0,120);
      await buy.getByRole('heading',{name:'Drift loop',exact:true}).waitFor();
      const art=buy.getByRole('img',{name:'Drift loop preview'});
      await art.waitFor();
      await a.page.waitForFunction(()=>Array.from(document.querySelector('canvas[aria-label="Drift loop preview"]')?.getContext('2d')?.getImageData(0,0,480,150).data??[])
        .some((value,index)=>index%4===3&&value>0));
      assert.equal(a.wallet.credits,650,'Wheel previews without purchasing');
      await a.page.keyboard.press('5');
      assert.equal(await buy.getByRole('button',{name:'Not enough credits',exact:true}).isDisabled(),true);
      await a.page.keyboard.press('2');
      await buy.getByRole('button',{name:/Buy Drift loop/}).click();
      await buy.getByText('300 credits · Drift loop equipped').waitFor();
      if(process.env.RELAY_TACTICAL_CAPTURE) await buy.screenshot({path:process.env.RELAY_TACTICAL_CAPTURE});
      assert.equal(b.wallet.credits,650);
      assert.equal((await owner.post(endpoint,{action:'purchase',matchId:(await owner.get(endpoint)).data.matchId,round:2,tagger:'sidearm'})).status,409);
      await buy.waitFor({state:'hidden',timeout:14500});
      assert.equal(a.wallet.phase,'active');
      assert.equal(a.frame.players.find(p=>p.id===owner.user.id).tagger,'compact');
      assert.equal((await owner.post(endpoint,{action:'purchase',matchId:(await owner.get(endpoint)).data.matchId,round:1,tagger:'sidearm'})).status,409);
      await a.page.getByRole('button',{name:'Play',exact:true}).click();
      await b.page.getByRole('button',{name:'Play',exact:true}).click();
      await a.page.getByText('Round 1',{exact:true}).waitFor();
      assert.equal(await a.page.getByText('1 alive',{exact:true}).count(),2);
      assert.deepEqual(a.errors,[]);assert.deepEqual(b.errors,[]);
      console.log('PASS B toggles shop, wheel and number keys preview, and the Round Tag HUD shows living teams.');
      console.log('PASS Round Tag is admin-gated and host-owned; private wallets, purchase and active equipment are authoritative.');
      return;
    }
    await la.getByRole('button',{name:'Start match'}).click();
    for(const seat of seats){
      if(seat.actor!==a)await seat.lobby.getByRole('button',{name:'Refresh lobby'}).click();
      await seat.lobby.getByRole('button',{name:'Enter match'}).click();
      const game=seat.actor.page.getByRole('region',{name:'Relay · '+mapName});
      await game.getByRole('button',{name:'Play',exact:true}).click();
      assert.equal(await game.getByRole('combobox').count(),0);
      if(process.env.RELAY_RENDERER)await seat.actor.page.waitForFunction(mode=>
        document.querySelector('canvas[aria-label="Versus field"]')?.dataset.renderer===mode,process.env.RELAY_RENDERER);
    }
    await until(()=>seats.every(({actor})=>actor.frame?.phase==='playing'&&actor.frame.players.length===seats.length),
      'all authenticated clients receive the full playing roster');
    for(const {actor} of seats){
      assert.deepEqual(actor.frame.arena,a.frame.arena);
      assert.equal(actor.frame.players.filter(player=>player.team===0).length,teamSize);
      assert.equal(actor.frame.players.filter(player=>player.team===1).length,teamSize);
      assert.ok(actor.frame.players.some(player=>player.id===actor.account.user.id));
    }
    assert.equal(a.frame.arena.id,mapId);
    console.log(`PASS ${seats.length} real browser sessions enter the same ${teamSize}v${teamSize} match.`);
    const pos=(actor,target)=>actor.frame?.players.find(p=>p.id===target.account.user.id);
    assert.equal(a.frame.physics,policy); assert.equal(b.frame.physics,policy);
    if(process.env.RELAY_SCENE_VISIBILITY==='1'){
      const field=a.page.getByLabel('Versus field');
      await a.page.bringToFront();
      await field.focus();
      await field.evaluate(canvas=>{
        const ctx=canvas.getContext('2d'), fill=ctx.fillRect;
        window.__relayScenePaints=0;
        ctx.fillRect=function(...args){window.__relayScenePaints++;return fill.apply(this,args);};
        for(const [key,value] of [['hidden',true],['visibilityState','hidden']]){
          Object.defineProperty(document,key,{configurable:true,get:()=>window.__relaySceneHidden?value:
            (key==='hidden'?false:'visible')});
        }
      });
      await a.page.waitForFunction(()=>window.__relayScenePaints>0);
      await a.page.keyboard.down('w');
      await until(()=>Math.hypot(a.input?.x??0,a.input?.y??0)>.5,'held movement sent');
      await a.page.evaluate(()=>{window.__relaySceneHidden=true;document.dispatchEvent(new Event('visibilitychange'));});
      const before=await a.page.evaluate(()=>window.__relayScenePaints), tick=b.tick;
      await until(()=>b.tick>tick+4&&a.tick>tick,'authoritative snapshots continue while hidden');
      assert.equal(await a.page.evaluate(()=>window.__relayScenePaints),before);
      await until(()=>a.input?.x===0&&a.input?.y===0,'hidden movement is neutral');
      const hiddenSeq=a.input.seq;
      await a.page.evaluate(()=>{window.__relaySceneHidden=false;document.dispatchEvent(new Event('visibilitychange'));});
      await a.page.waitForFunction(before=>window.__relayScenePaints>before,before);
      await until(()=>a.input?.seq>hiddenSeq,'input interval still running after return');
      assert.deepEqual([a.input.x,a.input.y],[0,0],'stale direction does not resume');
      await a.page.keyboard.up('w');
      await a.page.keyboard.down('w');
      try{await until(()=>Math.hypot(a.input?.x??0,a.input?.y??0)>.5,'fresh direction resumes');}
      finally{await a.page.keyboard.up('w');}
      assert.deepEqual(a.errors,[]);assert.deepEqual(b.errors,[]);
      console.log('PASS hidden Relay stops painting, receives match snapshots, and clears held movement on return.');
      return;
    }

    if(mouseLook){
      const game=a.page.getByRole('region',{name:'Relay · '+mapName});
      const field=game.getByLabel('Versus field');
      await a.page.bringToFront();
      if(!await field.evaluate(canvas=>document.pointerLockElement===canvas)){
        await game.getByRole('button',{name:'Menu',exact:true}).click();
        await game.getByRole('button',{name:'Resume',exact:true}).click();
      }
      await a.page.waitForFunction(()=>document.pointerLockElement?.getAttribute('aria-label')==='Versus field');
      const old=pos(b,a).yaw, pitch=a.input.pitch;
      const wrap=value=>Math.atan2(Math.sin(value),Math.cos(value));
      const move=(dx,dy)=>field.evaluate((node,[x,y])=>{
        node.dispatchEvent(new MouseEvent('mousemove',{bubbles:true,movementX:x,movementY:y}));
      },[dx,dy]);
      await move(30,-24);
      await until(()=>wrap(pos(b,a).yaw-old)<-.12&&a.input?.pitch>pitch+.1,
        'right/up mouse input travels through the actual Versus canvas and authoritative match');
      await move(-30,24);
      await until(()=>Math.abs(wrap(pos(b,a).yaw-old))<.03&&Math.abs(a.input?.pitch-pitch)<.03,
        'left/down mouse input reverses the look without changing the match');
      const projected=input=>input.x*Math.sin(old)-input.y*Math.cos(old);
      await a.page.keyboard.down('d');
      await until(()=>a.input&&projected(a.input)>.8,'D sends motion to camera-right');
      await a.page.keyboard.up('d');
      await a.page.keyboard.down('a');
      await until(()=>a.input&&projected(a.input)<-.8,'A sends motion to camera-left');
      await a.page.keyboard.up('a');
      await field.evaluate(()=>document.exitPointerLock());
      await game.getByRole('button',{name:'Resume',exact:true}).click();
      await a.page.waitForFunction(()=>document.pointerLockElement?.getAttribute('aria-label')==='Versus field');
      assert.deepEqual(a.errors,[]);assert.deepEqual(b.errors,[]);
      console.log('PASS default mouse capture and Resume, correct mouse look, and A/D screen-relative inputs in a real Enhanced match.');
      return;
    }
    if(captureOperative){
      function myPosition(actor){return actor.frame?.players.find(p=>p.id===actor.account.user.id);}
      async function move(actor,key,untilMatch,message){
        const field=actor.page.getByLabel('Versus field');
        await actor.page.bringToFront();
        await field.focus();
        await actor.page.keyboard.down(key);
        try{await until(()=>untilMatch(myPosition(actor)),message,13000);}
        finally{await actor.page.keyboard.up(key);}
      }
      await move(a,'w',p=>p.x>264,'Ember approaches the west side');
      await move(b,'w',p=>p.x<442,'Frost approaches the east side');
      await move(a,'d',p=>p.y<152,'Ember moves into the north lane');
      await move(b,'a',p=>p.y<152,'Frost traverses into the north lane');
      async function capturePair(label){
        for(const [actor,faction] of [[a,'Frost'],[b,'Ember']]){
          await actor.page.bringToFront();
          await actor.page.waitForFunction(()=>document.querySelector('canvas[aria-label="Versus field"]')?.dataset.operativeModels==='1',
            null,{timeout:15000});
          if(process.env.RELAY_ART)await actor.page.screenshot({path:process.env.RELAY_ART.replace('.png','-'+faction+'-'+label+'.png'),animations:'disabled',timeout:15000});
          assert.deepEqual(actor.errors,[]);
        }
      }
      await capturePair('Arena');
      if(process.env.RELAY_OPERATIVE_RECORD){
        await a.page.bringToFront();
        const {startRelayMatchCapture}=require('./relay-match-capture.cjs');
        const endCapture=await startRelayMatchCapture(a.page,process.env.RELAY_OPERATIVE_RECORD);
        try{
          await a.page.waitForTimeout(1400);
          await move(a,'w',p=>p.x>355,'Ember closes the distance');
          await a.page.waitForTimeout(1500);
          await a.page.keyboard.down('ArrowLeft');
          try{await a.page.waitForTimeout(140);}finally{await a.page.keyboard.up('ArrowLeft');}
          await a.page.waitForTimeout(1500);
        }finally{console.log('Real Chromium compositor capture:',await endCapture());}
      } else await move(a,'w',p=>p.x>355,'Ember closes the distance');
      await capturePair('Close');
      console.log('PASS actual two-seat WebGL match loaded each faction onto the arena depth buffer from an authoritative player position.');
      return;
    }
    if(large){
      assert.equal(a.frame.arena.width,1120);
      assert.equal(a.frame.arena.height,664);
      assert.equal(a.frame.projectileVersion,1);
      const game=a.page.getByRole('region',{name:'Relay · '+mapName});
      const field=game.locator('canvas').first();
      await field.press('f');
      await until(()=>b.bolts.length>0,'remote peer sees the new map’s first in-flight energy bolt');
      assert.deepEqual(b.frame.scores,[0,0]);
      const first=b.bolts[0];
      await until(()=>b.bolts.some(bolt=>bolt.id===first.id&&bolt.x>first.x),'remote bolt position advances before removal');
      await until(()=>!b.frame.bolts?.some(bolt=>bolt.id===first.id),'authoritative bolt stops or expires');
      if(process.env.RELAY_ART){
        const position=()=>a.frame.players.find(p=>p.id===a.account.user.id);
        await a.page.bringToFront();await field.focus();
        await a.page.keyboard.down('a');
        try{await until(()=>position().y<40,'reach the north service lane');}
        finally{await a.page.keyboard.up('a');}
        await a.page.keyboard.down('w');
        try{await until(()=>position().x>529,'pass the west gate along the service lane');}
        finally{await a.page.keyboard.up('w');}
        await a.page.keyboard.down('ArrowLeft');await a.page.waitForTimeout(500);await a.page.keyboard.up('ArrowLeft');
        await game.screenshot({path:process.env.RELAY_ART});
      }
      assert.deepEqual(a.errors,[]);assert.deepEqual(b.errors,[]);
      console.log('PASS both real browsers load the enlarged arena and observe a finite authoritative projectile.');
      return;
    }
    if(profiling){
      const before=seats.map(({actor})=>actor.tick);
      await profileRelay(a,b);
      await until(()=>seats.every(({actor},i)=>actor.frame?.phase==='playing'&&actor.tick>before[i]),
        'all registered clients continue receiving authoritative updates');
      assert.ok(seats.every(({actor})=>actor.errors.length===0));
      if(teamSize>1){
        const game=a.page.getByRole('region',{name:'Relay · Signal Ring'});
        const peerPosition=pos(a,b);
        await b.page.bringToFront();
        await b.page.keyboard.down('w');
        try {
          await until(()=>Math.hypot(pos(a,b).x-peerPosition.x,pos(a,b).y-peerPosition.y)>8,
            'authoritative peer movement reaches the observed screen');
        } finally { await b.page.keyboard.up('w'); }
        await a.page.bringToFront();
        const ack=a.ack, ticks=seats.map(({actor})=>actor.tick);
        await a.page.evaluate(()=>window.__relayDropSocket());
        await game.getByText('Reconnecting to the match…',{exact:true}).waitFor();
        await until(()=>a.ack>ack&&seats.every(({actor},i)=>actor.tick>ticks[i]&&
          actor.frame?.phase==='playing'&&actor.frame.players.length===seats.length),
        'full match recovers a dropped browser');
        console.log('PASS one browser reconnects to the full match while all other seats stay in it.');
      }
      return;
    }
    if(reconnect){
      const game=a.page.getByRole('region',{name:'Relay · Signal Ring'});
      if(olderBackend){
        assert.equal(a.tick,undefined);
        assert.equal(a.ack,undefined);
        assert.equal(a.frame.arena.relief,undefined);
        assert.ok(a.frame.players.every(player=>player.bot!==true));
        await game.getByRole('button',{name:'Menu',exact:true}).click();
        await game.getByRole('button',{name:'Loadout',exact:true}).click();
        await game.getByText('This match uses identical weapon stats.',{exact:true}).waitFor();
        await game.getByRole('button',{name:'Back',exact:true}).click();
        await game.getByRole('button',{name:'Resume',exact:true}).click();
        let count=0;
        a.page.on('websocket',ws=>ws.on('framereceived',({payload})=>{
          try {if(JSON.parse(payload).type==='relay:state')count++;}catch{}
        }));
        await a.page.waitForTimeout(12500);
        assert.equal(a.frame.phase,'playing');
        a.frame=null;
        await a.page.evaluate(()=>window.__relayDropSocket());
        await game.getByText('Reconnecting to the match…',{exact:true}).waitFor();
        await until(()=>count>0&&a.frame?.phase==='playing','scoped legacy frames resume');
        assert.equal(a.ack,undefined);
        assert.ok(b.frame?.phase==='playing');
        await a.page.keyboard.press('Space');
        await until(()=>(pos(a,a).lift??0)>0 && (pos(b,a).lift??0)>0,'server jump height reaches both browsers');
        assert.deepEqual(a.errors,[]);assert.deepEqual(b.errors,[]);
        console.log('PASS older backend stays on shared stats and flat terrain; survives 12 seconds and resumes the same authoritative match after disconnect.');
        return;
      }
      await until(()=>Number.isSafeInteger(a.ack),'initial enhanced input acknowledgement');
      const firstAck=a.ack;
      await a.page.waitForTimeout(12500);
      assert.ok(a.ack>firstAck,'sustained enhanced input stays connected beyond the gateway window');
      const before=a.ack,peerTick=b.tick;
      await a.page.evaluate(()=>window.__relayDropSocket());
      await game.getByText('Reconnecting to the match…',{exact:true}).waitFor();
      await until(()=>a.ack>before&&b.tick>peerTick,'match resumes with fresh authoritative input acknowledgement');
      await game.getByRole('button',{name:'Menu',exact:true}).click();
      await game.getByRole('button',{name:'Settings',exact:true}).click();
      await game.getByRole('button',{name:'Connection',exact:true}).click();
      await game.getByText(/Input response: .* ms/).waitFor();
      assert.deepEqual(a.errors,[]);assert.deepEqual(b.errors,[]);
      console.log('PASS two real enhanced clients survive sustained input, then one reconnects with fresh match acknowledgement and measured response.');
      return;
    }

    assert.equal(a.frame.loadoutStats,true);
    const loadoutSurface=a.page.getByRole('region',{name:'Relay · Signal Ring'});
    await loadoutSurface.getByRole('button',{name:'Menu',exact:true}).click();
    await loadoutSurface.getByRole('button',{name:'Loadout',exact:true}).click();
    await loadoutSurface.getByRole('combobox',{name:'Weapon'}).selectOption('scout');
    await loadoutSurface.getByText('Long-range precision',{exact:true}).waitFor();
    await loadoutSurface.getByRole('button',{name:'Back',exact:true}).click();
    await loadoutSurface.getByRole('button',{name:'Resume',exact:true}).click();
    await until(()=>pos(a,a).tagger==='scout'&&pos(b,a).tagger==='scout','both clients see the server-selected weapon');
    console.log('PASS selecting a weapon applies its stats in the actual match and both clients see the selection.');

    if(elevated){
      assert.ok(a.frame.arena.relief);
      try {
        await a.page.keyboard.down('d');
        await until(()=>pos(a,a).y>=380,'reaches the south ramp lane');
      } finally {await a.page.keyboard.up('d');}
      await a.page.waitForTimeout(300);
      try {
        await a.page.keyboard.down('w');
        await until(()=>pos(a,a).lift===32&&pos(b,a).lift===32,'both clients see authoritative deck elevation');
      } finally {await a.page.keyboard.up('w');}
      if(process.env.RELAY_DETAIL)await a.page.getByRole('region',{name:'Relay · Signal Ring'}).screenshot({path:process.env.RELAY_DETAIL});
      try {
        await a.page.keyboard.down('a');
        await until(()=>pos(a,a).lift===0&&pos(b,a).lift===0,'both clients see the drop to the floor');
      } finally {await a.page.keyboard.up('a');}
      assert.deepEqual(a.errors,[]); assert.deepEqual(b.errors,[]);
      console.log('PASS both real browsers see the same ramp traversal and drop.');return;
    }
    assert.equal(a.frame.arena.relief,undefined);
    if(policy==='enhanced'){
      await a.page.keyboard.press('Space');
      await until(()=>(pos(a,a).lift??0)>0 && (pos(b,a).lift??0)>0,'server jump height reaches both browsers');
      await until(()=>pos(a,a).lift===0 && pos(b,a).lift===0,'both browsers see the player land');
      assert.equal(await a.page.getByRole('region',{name:'Relay · Signal Ring'}).getByRole('combobox').count(),0);
      console.log('PASS enhanced: both players see a server-owned jump and landing.');
      assert.deepEqual(a.errors,[]); assert.deepEqual(b.errors,[]);
      return;
    }
    await a.page.keyboard.press('Space');
    assert.equal(pos(a,a).lift,undefined);
    // Take both first-person players around the middle cover into the north corridor.
    await Promise.all([a.page.keyboard.down('a'),b.page.keyboard.down('d')]);
    await until(()=>pos(a,a).y<29&&pos(b,b).y<29,'server receives both client movements');
    await Promise.all([a.page.keyboard.up('a'),b.page.keyboard.up('d')]);
    await Promise.all([a.page.keyboard.down('w'),b.page.keyboard.down('w')]);
    try {await until(()=>pos(a,b).x-pos(a,a).x<122,'opponents approach the wide corridor');}
    finally {await Promise.all([a.page.keyboard.up('w'),b.page.keyboard.up('w')]);}
    await a.page.waitForTimeout(380);
    const scene=a.page.getByRole('region',{name:'Relay · Signal Ring'});
    const peerClock=b.page.getByRole('region',{name:'Relay · Signal Ring'}).locator('time');
    const beforeTime=await peerClock.textContent();
    const frameBefore=b.frame.endsAt;
    await scene.locator('canvas').press('Escape');
    await scene.getByRole('heading',{name:/^(Controls paused|Paused)$/}).waitFor();
    assert.equal(a.frame.endsAt,frameBefore);
    await until(()=>b.frame.phase==='playing'&&b.frame.endsAt===frameBefore,'peer stays in the match');
    await b.page.waitForFunction(previous=>document.querySelector('.tc-game-hud time')?.textContent!==previous,beforeTime);
    await scene.getByRole('button',{name:'Settings',exact:true}).click();
    const graphics=scene.getByRole('combobox',{name:'Graphics'});
    await graphics.selectOption('performance');
    assert.ok(await scene.locator('canvas').evaluate(node=>node.width*node.height<140000));
    await graphics.selectOption('balanced');
    await scene.getByRole('button',{name:'Back',exact:true}).click();
    await scene.getByRole('button',{name:'Resume',exact:true}).click();
    assert.equal(await scene.getByRole('combobox').count(),0);
    console.log('PASS Escape pauses only the input; settings never replace the multiplayer session.');
    if(process.env.RELAY_DETAIL)await scene.screenshot({path:process.env.RELAY_DETAIL});
    await a.page.keyboard.down('w');
    try {await until(()=>pos(a,b).x-pos(a,a).x<70,'Ember approaches tag range');}
    finally {await a.page.keyboard.up('w');}
    await a.page.waitForTimeout(380);
    const delta=Math.atan2(pos(a,b).y-pos(a,a).y,pos(a,b).x-pos(a,a).x);
    if(Math.abs(delta)>.14){
      const key=delta>0?'ArrowLeft':'ArrowRight';
      await a.page.keyboard.down(key);
      await a.page.waitForTimeout(Math.abs(delta)*1000/1.65);
      await a.page.keyboard.up(key);
      await a.page.waitForTimeout(250);
    }
    if(process.env.RELAY_ART) await a.page.getByRole('region',{name:'Relay · Signal Ring'}).screenshot({path:process.env.RELAY_ART});
    await a.page.keyboard.press('f');
    try {await until(()=>a.frame?.scores[0]===1&&b.frame?.scores[0]===1,'one player tags the other and both see authoritative score',5000);}
    catch(e){console.error('Tag positions:',pos(a,a),pos(a,b));throw e;}
    console.log('PASS real controls move both server positions; one directional tag scores on both screens.');
    if(process.env.RELAY_FINISH==='1'){
      await until(()=>a.frame?.phase==='finished'&&b.frame?.phase==='finished','both clients observe the round ending',100000);
      assert.equal(a.frame.winner,0);
      assert.equal(b.frame.winner,0);
      await a.page.getByText('Ember wins.',{exact:true}).waitFor();
      await b.page.getByText('Ember wins.',{exact:true}).waitFor();
      console.log('PASS the real round timer expires and both sessions see the server-selected winner.');
    }
    assert.deepEqual(a.errors,[]);assert.deepEqual(b.errors,[]);
    if(process.env.RELAY_MATCH_CAPTURE)await a.page.screenshot({path:process.env.RELAY_MATCH_CAPTURE});
  }finally{if(browser)await browser.close();await instance.stop();}
})().catch(err=>{console.error(err);process.exitCode=1;});
