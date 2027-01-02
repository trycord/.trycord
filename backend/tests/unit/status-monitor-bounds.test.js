'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const http=require('node:http');
const {performance}=require('node:perf_hooks');
const {httpCheck}=require('../../src/status-monitor/checks');
const {createMonitor}=require('../../src/status-monitor/monitor');
const {loadConfig}=require('../../src/status-monitor/config');

test('strict health rejects HTTP 200 offline HTML, wrong JSON, oversized and streaming bodies',async t=>{
  const server=http.createServer((req,res)=>{
    switch(req.url){
      case '/good':res.writeHead(200,{'content-type':'application/json'});res.end('{"ok":true,"db":"ok"}');break;
      case '/offline':res.writeHead(200,{'content-type':'text/html'});res.end('<title>web server offline</title>');break;
      case '/wrong':res.writeHead(200,{'content-type':'application/json'});res.end('{"ok":"private-secret","db":"ok"}');break;
      case '/large':res.writeHead(200,{'content-type':'application/json'});res.end('{"ok":true,"db":"ok"}'+' '.repeat(300*1024));break;
      case '/drip':res.writeHead(200,{'content-type':'application/json'});res.write('{');const timer=setInterval(()=>res.write(' '),10);res.on('close',()=>clearInterval(timer));break;
      default:res.writeHead(503);res.end();
    }
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));t.after(()=>new Promise(resolve=>server.close(resolve)));
  const base='http://127.0.0.1:'+server.address().port;
  const target={expect:{status:[200],json:{ok:true,db:'ok'}}};
  assert.equal((await httpCheck(target,base+'/good',500)).ok,true);
  assert.equal((await httpCheck(target,base+'/offline',500)).ok,false);
  const mismatch=await httpCheck(target,base+'/wrong',500);
  assert.equal(mismatch.ok,false);assert.doesNotMatch(JSON.stringify(mismatch),/private-secret/);
  assert.match((await httpCheck(target,base+'/large',500)).error,/size limit/);
  const began=performance.now();const drip=await httpCheck(target,base+'/drip',120);
  assert.equal(drip.ok,false);assert.match(drip.error,/timed out/);assert.ok(performance.now()-began<800);
  assert.equal((await httpCheck(target,base+'/unavailable',500)).ok,false);
});
test('public status hides private probe URLs, honors failure/recovery thresholds, ignores disabled components',async()=>{
  let next={ok:false,ms:10,error:'Response was not JSON'};
  let time=0;
  const cfg={title:'Test',instance:'test',baseUrl:'https://admin:secret@private-host.test/?token=credential',intervalMs:1000,history:3,failureThreshold:2,recoveryThreshold:2,slowMs:100,timeoutMs:100,
    targets:[{id:'one',type:'http',url:'https://private-host.test/path?key=anothersecret',enabled:true},{id:'paused',type:'tcp',host:'private-db',port:3306,enabled:false}]};
  const monitor=createMonitor(cfg,{runCheck:async()=>next,now:()=>++time});
  await monitor.tick();assert.equal(monitor.getOverall(),'degraded');
  await monitor.tick();assert.equal(monitor.getOverall(),'down');
  next={ok:true,ms:10};await monitor.tick();assert.equal(monitor.getOverall(),'down');
  await monitor.tick();assert.equal(monitor.getOverall(),'up');
  const r=monitor.report();
  assert.equal(r.components[0].window.samples,3);assert.equal(r.components[1].enabled,false);
  assert.doesNotMatch(JSON.stringify(r),/private-host|private-db|secret|credential/);
  assert.equal(r.baseUrl,null);
});
test('history configuration cannot allocate an unbounded public status window',()=>{
  assert.equal(loadConfig({STATUS_MONITOR_HISTORY:'999999999'}).history,1440);
});

test('a confirmed outage is a single episode until enough consecutive timely checks recover it',async()=>{
  let next={ok:false,ms:10,error:'unavailable'};
  let time=0;
  const cfg={title:'Test',instance:'test',intervalMs:1000,history:3,failureThreshold:2,recoveryThreshold:2,slowMs:100,timeoutMs:100,
    targets:[{id:'one',type:'http',url:'/health',enabled:true},{id:'paused',type:'tcp',enabled:false}]};
  const monitor=createMonitor(cfg,{runCheck:async()=>next,now:()=>time+=1000});
  const read=()=>monitor.report().components[0];
  const sample=async(result)=>{next=result;await monitor.tick();return read();};
  const failure={ok:false,ms:10}, healthy={ok:true,ms:10}, slow={ok:true,ms:200};
  assert.equal((await sample(failure)).state,'degraded');
  assert.equal(read().observedOutage,null);
  assert.equal((await sample(failure)).state,'down');
  const opened=read().observedOutage.startedAt;
  assert.equal(read().observedOutage.recoveredAt,null);
  assert.equal((await sample(healthy)).state,'down');
  assert.equal((await sample(failure)).state,'down');
  assert.equal((await sample(slow)).state,'down');
  assert.equal((await sample(healthy)).state,'down');
  assert.equal(read().observedOutage.startedAt,opened);
  assert.equal((await sample(healthy)).state,'up');
  const recovered=read().observedOutage.recoveredAt;
  assert.ok(Date.parse(recovered)>Date.parse(opened));
  assert.equal((await sample(failure)).state,'degraded');
  assert.equal(read().observedOutage.recoveredAt,recovered);
  assert.equal((await sample(failure)).state,'down');
  assert.ok(Date.parse(read().observedOutage.startedAt)>Date.parse(recovered));
  assert.equal(read().observedOutage.recoveredAt,null);
  const external=read().observedOutage;external.startedAt='tampered';
  assert.notEqual(read().observedOutage.startedAt,'tampered');
  assert.equal(monitor.report().components[1].observedOutage,null);
});

test('status.json reports one observed outage from an actual loopback probe and recovery',async t=>{
  const {createServer}=require('../../src/status-monitor/server');
  let alive=false;
  const service=http.createServer((req,res)=>{
    res.writeHead(alive?200:503,{'content-type':'application/json'});
    res.end(JSON.stringify({ok:alive}));
  });
  const listen=server=>new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  await listen(service);
  t.after(()=>new Promise(resolve=>service.close(resolve)));
  const cfg={title:'Test',instance:'test',intervalMs:60000,history:3,failureThreshold:2,recoveryThreshold:2,slowMs:1000,timeoutMs:1000,
    targets:[{id:'one',name:'API',type:'http',url:'http://127.0.0.1:'+service.address().port+'/private?token=fixture-secret',
      expect:{status:[200],json:{ok:true}},enabled:true}]};
  const monitor=createMonitor(cfg);
  const api=createServer(cfg,monitor);
  await listen(api);
  t.after(()=>new Promise(resolve=>api.close(resolve)));
  const base='http://127.0.0.1:'+api.address().port;
  const read=async()=>{const r=await fetch(base+'/status.json');assert.equal(r.status,200);assert.equal(r.headers.get('cache-control'),'no-store');const body=await r.json();assert.doesNotMatch(JSON.stringify(body),/fixture-secret|127\.0\.0\.1/);return body;};
  await monitor.tick();await monitor.tick();
  const confirmed=await read();
  assert.equal(confirmed.overall,'down');
  const opened=confirmed.components[0].observedOutage.startedAt;
  alive=true;await monitor.tick();alive=false;await monitor.tick();
  const interrupted=await read();
  assert.equal(interrupted.overall,'down');
  assert.deepEqual(interrupted.components[0].observedOutage,{startedAt:opened,recoveredAt:null});
  alive=true;await monitor.tick();await monitor.tick();
  const recovered=await read();
  assert.equal(recovered.overall,'up');
  assert.equal(recovered.components[0].observedOutage.startedAt,opened);
  assert.ok(recovered.components[0].observedOutage.recoveredAt);
  assert.equal((await fetch(base+'/health')).status,200);
  assert.match(await (await fetch(base+'/metrics')).text(),/trycord_status_up\{target="one"\} 1/);
});
