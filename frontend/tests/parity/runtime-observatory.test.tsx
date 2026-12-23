// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
const backend=vi.hoisted(()=>({runtimeResources:vi.fn()}));
vi.mock('../../src/platform/platformAdminApi',()=>({platformAdminApi:backend}));
import { RuntimeMetricsPanel } from '../../src/screens/RuntimeMetricsPanel';
import { graphPath, metricPoints, pollDelay, samples, utilization } from '../../src/screens/runtimeHistory';
const base=Date.parse('2026-12-23T12:00:00Z');
const sample=(at:number,counter:number,extra:Record<string,unknown>={})=>({timestamp:new Date(base+at).toISOString(),intervalMs:1000,claimQueries:counter,rssBytes:1048576,workers:4,...extra});
const response=(n=1)=>({running:true,intervalMs:1000,sampleCount:2,runtime:{workers:4,cpuThreads:{active:0,queued:0}},history:[sample(0,0),sample(1000,n)]});
afterEach(()=>{cleanup();vi.restoreAllMocks();vi.useRealTimers();backend.runtimeResources.mockReset();});
describe('resource graph data',()=>{
  it('uses actual timing and deltas, with gaps for resets and missing samples',()=>{
    const history=samples([sample(0,5),sample(1000,7),sample(2000,1),sample(9000,9),sample(10000,11)]);
    expect(metricPoints(history,'claimQueries',1,true,1000).map(p=>p.value)).toEqual([null,2,null,null,2]);
    const pts=metricPoints(history,'rssBytes',1/1048576,false,1000);
    expect(pts.map(p=>p.gap)).toEqual([true,false,false,true,false]);
    expect(graphPath(pts,base,base+10000,2).match(/M/g)).toHaveLength(2);
    expect(metricPoints(samples([sample(0,0,{cpuOneCorePercent:null}),sample(1000,1,{cpuOneCorePercent:180})]),'cpuOneCorePercent').map(p=>p.value)).toEqual([null,180]);
  });
  it('never invents utilization or clamps actual overcapacity values',()=>{
    expect(utilization(1,0)).toBeNull();expect(utilization(null,4)).toBeNull();
    expect(utilization(6,4)).toEqual({percent:150,filled:100});expect(utilization(1,4)).toEqual({percent:25,filled:25});
  });
  it('bounds history and poll frequency',()=>{
    expect(samples(Array.from({length:2000},(_,i)=>sample(i,i))).length).toBe(1440);
    expect(samples([{timestamp:'invalid'}])).toEqual([]);
    expect(pollDelay(1)).toBe(2000);expect(pollDelay(300000)).toBe(30000);expect(pollDelay(30000,3)).toBe(60000);
  });
});
describe('live panel',()=>{
  it('updates, pauses, resumes and stops on unmount',async()=>{
    vi.useFakeTimers();
    vi.spyOn(document,'hidden','get').mockReturnValue(false);
    backend.runtimeResources.mockResolvedValue(response());
    const view=render(<RuntimeMetricsPanel/>);
    await act(async()=>{});
    expect(backend.runtimeResources).toHaveBeenCalledTimes(1);
    expect(view.getByRole('region',{name:'Live resource graphs'})).toBeTruthy();
    expect(view.getByRole('region',{name:'Live utilization charts'}).querySelectorAll('svg')).toHaveLength(4);
    await act(async()=>{await vi.advanceTimersByTimeAsync(2000);});
    expect(backend.runtimeResources).toHaveBeenCalledTimes(2);
    fireEvent.click(view.getByRole('button',{name:'Pause live'}));
    await act(async()=>{await vi.advanceTimersByTimeAsync(20000);});
    expect(backend.runtimeResources).toHaveBeenCalledTimes(2);
    fireEvent.click(view.getByRole('button',{name:'Resume live'}));
    await act(async()=>{});
    expect(backend.runtimeResources).toHaveBeenCalledTimes(3);
    view.unmount();
    await act(async()=>{await vi.advanceTimersByTimeAsync(20000);});
    expect(backend.runtimeResources).toHaveBeenCalledTimes(3);
  });
  it('aborts hidden requests; never overlaps; resumes fresh when visible',async()=>{
    vi.useFakeTimers();
    const hidden=vi.spyOn(document,'hidden','get').mockReturnValue(false);
    backend.runtimeResources.mockImplementationOnce(()=>new Promise(()=>{})).mockResolvedValue(response());
    const view=render(<RuntimeMetricsPanel/>);
    expect(backend.runtimeResources).toHaveBeenCalledTimes(1);
    const signal=backend.runtimeResources.mock.calls[0]![0] as AbortSignal;
    await act(async()=>{await vi.advanceTimersByTimeAsync(20000);});
    expect(backend.runtimeResources).toHaveBeenCalledTimes(1);
    hidden.mockReturnValue(true);
    fireEvent(document,new Event('visibilitychange'));
    expect(signal.aborted).toBe(true);
    await act(async()=>{await vi.advanceTimersByTimeAsync(20000);});
    expect(backend.runtimeResources).toHaveBeenCalledTimes(1);
    hidden.mockReturnValue(false);
    fireEvent(document,new Event('visibilitychange'));
    await act(async()=>{});
    expect(backend.runtimeResources).toHaveBeenCalledTimes(2);
    expect(view.getByRole('region',{name:'Live resource graphs'})).toBeTruthy();
  });
  it('clears private data and stops polling if permission is lost', async()=>{
    vi.spyOn(document,'hidden','get').mockReturnValue(false);
    backend.runtimeResources.mockResolvedValueOnce(response()).mockRejectedValueOnce({status:403});
    const view=render(<RuntimeMetricsPanel/>);
    await view.findByRole('region',{name:'Live resource graphs'});
    fireEvent.click(view.getByRole('button',{name:'Refresh runtime'}));
    await view.findByText('You do not have permission to read runtime metrics.');
    expect(view.queryByRole('region',{name:'Live resource graphs'})).toBeNull();
    expect(view.getByRole('button',{name:'Resume live'})).toBeTruthy();
    await waitFor(()=>expect(backend.runtimeResources).toHaveBeenCalledTimes(2));
  });
});
