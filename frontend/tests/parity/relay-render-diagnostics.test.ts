import {expect,it} from 'vitest';
import {RelayFrameMonitor,relayMipByteEstimate} from '../../src/features/activities/relayRenderDiagnostics';

function samples(monitor:RelayFrameMonitor,count:number,interval:number,adaptive:boolean){
  let last;
  for(let i=0;i<count;i++)last=monitor.sample(interval,3,adaptive)??last;
  return last;
}
it('collects actual frame cadence and synchronous render time without modifying fixed quality',()=>{
  const monitor=new RelayFrameMonitor();
  const report=samples(monitor,120,40,false);
  expect(report).toEqual({frames:24,fps:25,p50Ms:40,p95Ms:40,renderP50Ms:3});
  expect(monitor.scale).toBe(1);
});

it('steps down only after two slow windows and stops at seventy percent',()=>{
  const monitor=new RelayFrameMonitor();
  samples(monitor,24,40,true);
  expect(monitor.scale).toBe(1);
  samples(monitor,24,40,true);
  expect(monitor.scale).toBe(.9);
  samples(monitor,250,42,true);
  expect(monitor.scale).toBe(.7);
});

it('requires sustained recovery and does not infer a stall from a suspended tab',()=>{
  const monitor=new RelayFrameMonitor();
  samples(monitor,24,40,true);
  expect(monitor.sample(870,1,true)).toBeNull();
  samples(monitor,24,40,true);
  expect(monitor.scale).toBe(1);
  samples(monitor,24,40,true);
  expect(monitor.scale).toBe(.9);
  samples(monitor,60*3,16,true);
  expect(monitor.scale).toBe(.9);
  samples(monitor,60,16,true);
  expect(monitor.scale).toBe(1);
});

it('reports nominal mip storage without disguising the existing Relay atlas size',()=>{
  expect(relayMipByteEstimate(128,5)).toBe(436900);
  expect(relayMipByteEstimate(1,5)).toBe(20);
});
