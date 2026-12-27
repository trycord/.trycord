// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { PlatformAdmin } from '../../src/screens/PlatformAdmin';
import { platformAdminApi as api } from '../../src/platform/platformAdminApi';
import * as transport from '../../src/platform/api';
const host={timestamp:'2026-12-27T20:00:00Z',hostname:'trycord-pi',platform:'linux',arch:'arm64',uptimeSeconds:9000,loadAverage:[1,2,3],cpu:{cores:2,percent:35,perCore:[20,50]},memory:{totalBytes:8*1024**3,usedBytes:4*1024**3,availableBytes:4*1024**3,swapTotalBytes:0,swapUsedBytes:0},storage:[],network:[],temperatures:[{name:'CPU',celsius:70.5}],fans:[],processes:[]};
const smp={available:true,service:'trycord-smp',status:'online',reason:null,pending:false,consoleAvailable:true,gracefulLifecycle:true,logs:['Server started']};
const identity=(permissions:string[])=>({userId:'owner',role:'owner',roleLabel:'Owner',permissions});
afterEach(()=>{cleanup();vi.restoreAllMocks();vi.unstubAllGlobals();});
it('admin link, direct screen, actual temperature and missing fan, confirmed Minecraft operation',async()=>{vi.spyOn(api,'identity').mockResolvedValue(identity(['*']));const req=vi.spyOn(transport,'request').mockImplementation(async(method,path)=>method==='POST'?{accepted:true}:path.endsWith('/smp')?smp:host as never);const {rerender}=render(<PlatformAdmin/>);expect((await screen.findByRole('link',{name:'System Monitor'})).getAttribute('href')).toBe('/admin/system-monitor');rerender(<PlatformAdmin section="system-monitor"/>);expect(await screen.findByText('70.5 °C',{selector:'.ta-system-value'})).toBeTruthy();expect(screen.getByText('No fan RPM sensor available.')).toBeTruthy();fireEvent.click(screen.getByRole('button',{name:'Minecraft · Trycord SMP'}));await screen.findByText('Server started');fireEvent.click(screen.getByRole('button',{name:'Restart'}));expect(req.mock.calls.filter(c=>c[0]==='POST')).toHaveLength(0);fireEvent.click(screen.getByRole('button',{name:'Confirm restart'}));await waitFor(()=>expect(req.mock.calls.find(c=>c[0]==='POST')?.[2]?.body).toEqual({action:'restart',confirmation:'restart'}));});
it('denied platform role cannot mount system monitor or request metrics',async()=>{vi.spyOn(api,'identity').mockResolvedValue(identity(['platform.overview']));const req=vi.spyOn(transport,'request');render(<PlatformAdmin section="system-monitor"/>);expect(await screen.findByText('Your platform role does not grant access to this section.')).toBeTruthy();expect(req.mock.calls.some(c=>String(c[1]).includes('/system-monitor'))).toBe(false);});
it('fallback backend stays unavailable without fake controls',async()=>{vi.spyOn(api,'identity').mockResolvedValue(identity(['*']));vi.spyOn(transport,'request').mockImplementation(async(_m,p)=>p.endsWith('/smp')?{...smp,available:false,reason:'SMP controls are disabled.'} as never:host as never);render(<PlatformAdmin section="system-monitor"/>);await screen.findByText('70.5 °C',{selector:'.ta-system-value'});fireEvent.click(screen.getByRole('button',{name:'Minecraft · Trycord SMP'}));await screen.findByText('SMP controls are disabled.');expect(screen.queryByRole('button',{name:'Restart'})).toBeNull();});

import { appendHostSample, HISTORY_CAPACITY, sensorKind, thermalState, type HostSample, type SystemSnapshot } from '../../src/screens/SystemMonitorHost';
it('history stores only actual unique timestamps, bounds retention, keeps missing values null and resets on changed host',()=>{
  let samples:HostSample[]=[];
  const start=Date.parse(host.timestamp);
  for(let i=0;i<80;i++)samples=appendHostSample(samples,{...host,timestamp:new Date(start+i*5000).toISOString()} as SystemSnapshot);
  expect(samples).toHaveLength(HISTORY_CAPACITY);
  expect(samples[0]?.at).toBe(start+20*5000);
  expect(samples.at(-1)?.temperature).toBe(70.5);expect(samples.at(-1)?.cpuTemperature).toBe(70.5);expect(samples.at(-1)?.rp1Temperature).toBe(null);
  expect(samples.at(-1)?.rx).toBe(null);
  expect(appendHostSample(samples,{...host,timestamp:new Date(start+79*5000).toISOString()} as SystemSnapshot)).toBe(samples);
  expect(appendHostSample(samples,{...host,hostname:'different',timestamp:new Date(start+80*5000).toISOString()} as SystemSnapshot)).toHaveLength(1);
  expect(thermalState(null)).toBe('unavailable');expect(thermalState(78.8)).toBe('warm');expect(thermalState(80)).toBe('high');
});
it('responsive host workspace exposes real charts, thermal bands, stopped fan, sorting and refresh controls',async()=>{
  vi.spyOn(api,'identity').mockResolvedValue(identity(['*']));
  const fixture={...host,temperatures:[{name:'CPU',celsius:78.8},{name:'rp1_adc temp1',celsius:85.5}],fans:[{name:'Fan',rpm:0}],processes:[{pid:1,name:'java',cpuPercent:2,rssBytes:4000},{pid:2,name:'node',cpuPercent:40,rssBytes:1000}]};
  vi.spyOn(transport,'request').mockResolvedValue(fixture);
  render(<PlatformAdmin section="system-monitor"/>);
  await screen.findByText('78.8 °C',{selector:'.ta-system-value'});
  expect(screen.getAllByRole('heading',{name:'System Monitor'})).toHaveLength(1);
  expect(screen.getByText('Warm',{selector:'.ta-system-thermal-badge'})).toBeTruthy();expect(screen.getByText(/RP1 ADC is an uncalibrated sensor/)).toBeTruthy();expect(sensorKind('rp1_adc temp1')).toBe('rp1');
  expect(screen.getByText('0 RPM · stopped / not detected')).toBeTruthy();
  expect(screen.getByRole('img',{name:/CPU utilization, actual measurements/})).toBeTruthy();
  expect(screen.getByRole('img',{name:/Network transfer rates, actual measurements/})).toBeTruthy();
  const table=screen.getByRole('table');expect(table.querySelector('tbody tr')?.textContent).toContain('java');
  fireEvent.click(screen.getByRole('button',{name:'CPU'}));expect(table.querySelector('tbody tr')?.textContent).toContain('node');
  fireEvent.click(screen.getByRole('button',{name:'Pause'}));expect(await screen.findByText('Auto-refresh paused')).toBeTruthy();
  fireEvent.click(screen.getByRole('button',{name:'Resume'}));expect(screen.getByText('Auto-refresh · 5s')).toBeTruthy();
});
