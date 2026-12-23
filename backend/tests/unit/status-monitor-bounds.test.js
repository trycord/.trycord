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
