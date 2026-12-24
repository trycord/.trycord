// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, waitFor, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
const api=vi.hoisted(()=>({request:vi.fn()}));
vi.mock('../../src/platform/api',()=>({...api,ApiError:class ApiError extends Error{status=404}}));
import { AdminStressTest } from '../../src/screens/AdminStressTest';
const ready={supported:true,available:true,reason:null,nonce:'instance-challenge',maxThreads:2,durations:[5,10,20],thermalLimitC:75,temperatureC:null,cooldownMs:0,run:null};
const run={id:'run-one',state:'running',reason:null,durationMs:5000,elapsedMs:1000,threads:1,dutyPercent:25,operations:4000,hashesPerSecond:4000,peakTemperatureC:null,samples:[{elapsedMs:500,hashesPerSecond:1000,eventLoopDelayMs:0,temperatureC:null},{elapsedMs:1000,hashesPerSecond:4000,eventLoopDelayMs:1,temperatureC:null}]};
const active={...ready,available:false,nonce:null,run};
afterEach(()=>{cleanup();vi.restoreAllMocks();api.request.mockReset();});
it('confirms explicitly, sends only fixed workload to the selected backend, and stops by run identity',async()=>{
  vi.spyOn(document,'hidden','get').mockReturnValue(false);
  api.request.mockImplementation((method:string,path:string)=>Promise.resolve(method==='GET'?ready:path.endsWith('/stop')?{...active,run:{...run,state:'stopped'}}:active));
  const view=render(<AdminStressTest active blocked={false}/>);
  const start=view.getByRole('button',{name:'Start stress test'}) as HTMLButtonElement;
  await waitFor(()=>expect(start.disabled).toBe(false));
  fireEvent.click(start); let dialog=await view.findByRole('dialog');
  fireEvent.click(within(dialog).getByRole('button',{name:'Cancel'}));
  expect(api.request.mock.calls.filter(c=>c[0]==='POST')).toHaveLength(0);
  // Keep the real active state during subsequent status polls.
  api.request.mockImplementation((_method:string,path:string)=>Promise.resolve(path.endsWith('/stop')?{...active,run:{...run,state:'stopped'}}:active));
  fireEvent.click(start);dialog=await view.findByRole('dialog');fireEvent.click(within(dialog).getByRole('button',{name:'Confirm stress test'}));
  await view.findByRole('img',{name:'Measured benchmark throughput over elapsed time'});
  expect(api.request.mock.calls.find(c=>c[0]==='POST')).toEqual(['POST','/api/admin/diagnostics/stress-test',{timeoutMs:5000,body:{confirmation:'start local stress test',nonce:'instance-challenge',durationSeconds:5,threads:1,dutyPercent:25}}]);
  fireEvent.click(view.getByRole('button',{name:'Emergency stop'}));
  await waitFor(()=>expect(api.request.mock.calls.some(c=>c[0]==='POST'&&c[1].endsWith('/stop')&&c[2].body.id==='run-one')).toBe(true));
});
it('does not request anything from a hidden unopened tab, or start with unsaved edits',async()=>{
  vi.spyOn(document,'hidden','get').mockReturnValue(false);api.request.mockResolvedValue(ready);
  const view=render(<AdminStressTest active={false} blocked/>);
  await act(async()=>{});expect(api.request).not.toHaveBeenCalled();
  view.rerender(<AdminStressTest active blocked/>);
  await view.findByText('Ready');expect((view.getByRole('button',{name:'Start stress test'}) as HTMLButtonElement).disabled).toBe(true);
});
it('old backend is unavailable, not a placebo start button',async()=>{
  vi.spyOn(document,'hidden','get').mockReturnValue(false);
  const {ApiError}=await import('../../src/platform/api');api.request.mockRejectedValue(new ApiError('NOT_FOUND','not found',404));
  const view=render(<AdminStressTest active blocked={false}/>);
  await view.findByText(/update the backend to enable stress testing/);
  expect((view.getByRole('button',{name:'Start stress test'}) as HTMLButtonElement).disabled).toBe(true);
  expect(api.request.mock.calls.filter(c=>c[0]==='POST')).toHaveLength(0);
});
