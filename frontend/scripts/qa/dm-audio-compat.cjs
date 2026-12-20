'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const {chromium,devices}=require('playwright-core');
const service=require('../../../backend/src/services/dm-calls.js').makeDmCalls();
const origin='http://127.0.0.1:41488';
const root=path.resolve(__dirname,'../../dist');
const route='/api/dms/local-test/call';
const peers=['caller','recipient'].map((id)=>({id,username:id,displayName:id,createdAt:'2026-01-01'}));
const type={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.webmanifest':'application/manifest+json','.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2'};
(async()=>{
  const launch=async()=>chromium.launch({
    executablePath:process.env.CHROME_BIN || await require('@sparticuz/chromium').default.executablePath(),
    args:['--no-sandbox','--disable-dev-shm-usage','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream','--autoplay-policy=no-user-gesture-required','--disable-features=WebRtcHideLocalIpsWithMdns','--allow-loopback-in-peer-connection','--no-zygote','--single-process'],
  });
  const browsers=await Promise.all([launch(),launch()]);
  const errors=[];
  try {
    async function open(who){
      const actor=peers[who],other=peers[1-who],token='fixture-'+who;
      const ctx=await browsers[who].newContext({...(!who?{viewport:{width:1280,height:800}}:devices['iPhone 13']),permissions:['microphone','camera']});
      const dm={id:'local-test',peer:other,unreadCount:0,lastMessage:null,isGroup:false,members:peers,messages:[]};
      await ctx.route('**/*',async r=>{
        const url=new URL(r.request().url()), pathname=url.pathname;
        if(url.origin!==origin)return r.abort();
        if(pathname===route){
          if(r.request().method()==='POST'){
            assert.equal(r.request().headers().authorization,'Bearer '+token);
            const ok=service.action('local-test',actor.id,other.id,r.request().postDataJSON());
            if(!ok)return r.fulfill({status:409,json:{error:'fixture action refused'}});
          }
          if(url.searchParams.has('ice'))return r.fulfill({json:{iceServers:[]}});
          return r.fulfill({json:{call:service.read('local-test',actor.id)}});
        }
        if(pathname.startsWith('/api/')) {
          const values={'/api/health':{ok:true,db:'ok'},'/api/auth/ws/ticket':{ticket:null},
            '/api/users/me':actor,'/api/dms':[dm],'/api/dms/local-test':dm,'/api/dms/invites':[],
            '/api/notifications':{notifications:[],unread:0}};
          return r.fulfill({json:values[pathname]??(pathname.endsWith('/encryption')?{enabled:false}:[])});
        }
        let rel=pathname.replace(/^\/app\//,'').replace(/^\//,'');
        if(!path.extname(rel))rel='index.html';
        let body;
        try{body=await fs.readFile(path.join(root,rel));}catch{return r.fulfill({status:404});}
        if(rel==='index.html')body=body.toString().replace('<base href="/">','<base href="/app/">');
        return r.fulfill({body,contentType:type[path.extname(rel)]??'application/octet-stream'});
      });
      await ctx.addInitScript(({token,who})=>{
        localStorage.setItem('trycord.backendUrl',location.origin);
        localStorage.setItem('trycord.token.'+location.origin,token);
        Object.defineProperty(navigator,'standalone',{get:()=>who===1});
        const PC=window.RTCPeerConnection;
        window.RTCPeerConnection=class extends PC {
          constructor(...args){ super(...args); window.qaPeer=this; }
        };
        if(who===1){
          // Reproduce a stricter autoplay policy without replacing the real audio playback after consent.
          const realPlay=HTMLMediaElement.prototype.play;
          let letPlay=false;
          document.addEventListener('click',ev=>{
            if(ev.target instanceof Element && ev.target.closest('button')?.textContent?.trim()==='Play call audio')letPlay=true;
          },true);
          HTMLMediaElement.prototype.play=function(){
            if(this instanceof HTMLAudioElement && this.classList.contains('tc-dm-call-audio')&&!letPlay)
              return Promise.reject(new DOMException('Fixture autoplay blocked','NotAllowedError'));
            return realPlay.call(this);
          };
        }
      },{token,who});
      const page=await ctx.newPage();
      page.on('pageerror',err=>errors.push(err.message));
      page.setDefaultTimeout(20000);
      await page.goto(origin+'/app/dms/local-test');
      try { await page.getByRole('button',{name:'Start video call'}).waitFor({timeout:8000}); } catch (error) { console.error(who,page.url(),(await page.locator('body').innerText()).slice(0,1500),errors); throw error; }
      return page;
    }
    const caller=await open(0),recipient=await open(1);
    await caller.getByRole('button',{name:'Start video call'}).click();
    await recipient.getByRole('button',{name:'Accept',exact:true}).tap();
    const mic=caller.getByRole('button',{name:'Turn microphone on'});
    await mic.click();
    await caller.getByRole('button',{name:'Mute microphone'}).waitFor();
    const recover=recipient.getByRole('button',{name:'Play call audio'});
    try { await recover.waitFor({timeout:17000}); }
    catch (error) {
      for(const p of [caller,recipient]){
        console.error((await p.locator('.tc-dm-call').innerText()).slice(0,400),
          await p.evaluate(()=>{const pc=window.qaPeer;return pc&&[pc.connectionState,pc.iceConnectionState,pc.iceGatheringState,
            pc.getTransceivers().map(x=>[x.currentDirection,x.receiver.track.kind,x.receiver.track.muted,x.sender.track?.kind])];}));
      }
      console.error(errors);throw error;
    }
    const stage=recipient.locator('.tc-dm-call-stage');
    assert.equal(await stage.isVisible(),false,'the camera-free stage must stay hidden');
    await recipient.screenshot({path:'/workspace/shared/Trycord-DM-Audio-Playback-Recovery.png',scale:'css'});
    await recover.tap();
    await recover.waitFor({state:'detached'});
    await recipient.waitForFunction(()=>{const a=document.querySelector('.tc-dm-call-audio');return a?.currentTime>.18&&!a.paused&&a.srcObject?.getAudioTracks().length===1;});
    await caller.getByRole('button',{name:'Turn camera on'}).click();
    const video=recipient.locator('.tc-dm-call-stage video[aria-label="Remote participant"]');
    await video.waitFor({state:'visible'});
    await recipient.waitForFunction(()=>document.querySelector('.tc-dm-call-stage video[aria-label="Remote participant"]')?.videoWidth>0);
    assert.deepEqual(await video.evaluate(v=>[v.srcObject.getAudioTracks().length,v.srcObject.getVideoTracks().length]),[0,1]);
    await caller.getByRole('button',{name:'End call'}).click();
    await recipient.getByRole('button',{name:'Start video call'}).waitFor();
    assert.ok(await recipient.locator('.tc-dm-call-audio').evaluate(a=> a.paused&&a.srcObject===null));
    assert.deepEqual(errors,[]);
    console.log('PASS two production React clients + real loopback WebRTC: blocked mic-only audio recovers on touch, audio runs with hidden camera, video later streams separately, hangup clears playout.');
  }finally{await Promise.all(browsers.map(browser=>browser.close()));}
})().catch(err=>{console.error(err);process.exitCode=1;});
