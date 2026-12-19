import {expect,it} from 'vitest';
import { AETHER_PROFILE_SAMPLES,AetherThreeProfileWindow,aetherRenderCounters,aetherWebGpuSubmission } from '../../src/features/activities/clientThreeProfiler';

it('keeps bounded samples and nearest-rank percentiles with no unmeasured GPU numbers',()=>{
  const window=new AetherThreeProfileWindow();
  for(let i=1;i<=200;i++)window.record(i*16,i*16+i/100,null);
  const report=window.snapshot('webgl2',{width:1280,height:720});
  expect(report.renderCallWallTime.samples).toBe(AETHER_PROFILE_SAMPLES);
  expect(report.renderCallWallTime.p50Ms).toBeCloseTo(1.1);
  expect(report.renderCallWallTime.p95Ms).toBeCloseTo(1.91);
  expect(report.renderCallWallTime.lastMs).toBe(2);
  expect(report.submitInterval).toEqual({samples:180,lastMs:16,p50Ms:16,p95Ms:16});
  expect(report).toMatchObject({gpuFrameMs:null,gpuMemoryBytes:null,assetLoadMs:null,counters:null,ignoredIdleGaps:0});
  expect(report.drawingBuffer).toEqual({width:1280,height:720});
});

it('does not count idle gaps or hidden/failed renders as render cadence, and can reset on extent/backend changes',()=>{
  const window=new AetherThreeProfileWindow();
  window.record(10,11,null);
  window.record(20,21,null);
  window.record(1000,1003,null);
  window.markGap();
  window.record(1100,1101,null);
  window.record(1116,1115,null);
  window.record(1200,1210,null);
  const got=window.snapshot('webgpu',{width:0,height:0});
  expect(got.submitInterval).toEqual({samples:1,lastMs:10,p50Ms:10,p95Ms:10});
  expect(got.ignoredIdleGaps).toBe(1);
  expect(got.renderCallWallTime.samples).toBe(5);
  expect(got.drawingBuffer).toBeNull();
  window.reset();
  expect(window.snapshot('webgl2',null)).toMatchObject({counters:null,ignoredIdleGaps:0,
    submitInterval:{samples:0,lastMs:null,p50Ms:null,p95Ms:null},
    renderCallWallTime:{samples:0,lastMs:null,p50Ms:null,p95Ms:null}});
});

it('does not mistake cumulative WebGPU render calls for draw calls or invent unsupported data',()=>{
  const before=aetherRenderCounters({render:{calls:40,drawCalls:9,triangles:68,points:21}},'webgpu');
  const after=aetherRenderCounters({render:{calls:41,drawCalls:12,triangles:90,points:0},memory:{geometries:3,textures:0}},'webgpu');
  expect(aetherWebGpuSubmission(before,after)).toEqual({drawCalls:3,triangles:22,lines:null,points:null,geometryObjects:3,textureObjects:0});
  expect(aetherRenderCounters({render:{calls:2,triangles:24,lines:0,points:0},memory:{geometries:1,textures:0}},'webgl2'))
    .toEqual({drawCalls:2,triangles:24,lines:0,points:0,geometryObjects:1,textureObjects:0});
  expect(aetherRenderCounters({render:{calls:-2,points:NaN}},'webgl2')).toEqual({
    drawCalls:null,triangles:null,lines:null,points:null,geometryObjects:null,textureObjects:null,
  });
});
