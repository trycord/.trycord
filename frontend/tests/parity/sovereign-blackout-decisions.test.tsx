// @vitest-environment jsdom
import {cleanup,fireEvent,render,screen} from '@testing-library/react';
import {afterEach,expect,it,vi} from 'vitest';
import {spindleCue} from '../../src/features/activities/blackoutSpindleAudio';
import BlackoutActivity from '../../src/features/activities/BlackoutActivity';
import SovereignActivity from '../../src/features/activities/SovereignActivity';

afterEach(()=>{
  cleanup();
  localStorage.clear();
});
const click = (name:string) => fireEvent.click(screen.getByRole('button',{name}));

it('starts, resumes and ends a real Sovereign conservation order',()=>{
  let page=render(<SovereignActivity saveKey="sovereign-test" onExit={vi.fn()} />);
  click('Begin Common Ground');
  expect(screen.getByText(/12 demand/)).toBeTruthy();
  click('Start food conservation');
  expect(screen.getByText(/9 demand/)).toBeTruthy();
  expect(screen.getByText(/Food conservation · 2 months left/)).toBeTruthy();
  expect(screen.queryByRole('button',{name:'Start food conservation'})).toBeNull();
  click('Save');
  page.unmount();
  page=render(<SovereignActivity saveKey="sovereign-test" onExit={vi.fn()} />);
  click('Load local save');
  expect(screen.getByText(/Food conservation · 2 months left/)).toBeTruthy();
  click('Advance month without an order');
  expect(screen.getByText(/1 month left/)).toBeTruthy();
  click('Advance month without an order');
  expect(screen.getByText(/12 demand/)).toBeTruthy();
  expect(screen.getByRole('button',{name:'Start food conservation'})).toBeTruthy();
  page.unmount();
});

it('Blackout spends the single hush field, restores its counter and exposes suppressed noise',()=>{
  let page=render(<BlackoutActivity saveKey="blackout-test" onExit={vi.fn()} />);
  fireEvent.change(screen.getByLabelText('Scenario seed'),{target:{value:'0'}});
  click('Enter the observatory');
  click('Glass Rotunda');
  click('Moth Locker');
  click('Take the sun spindle');
  click('Spindle Chamber');
  click('Place hush field');
  expect(screen.getByText('Hush field in Spindle Chamber · 4 turns left')).toBeTruthy();
  click('Save');
  page.unmount();
  page=render(<BlackoutActivity saveKey="blackout-test" onExit={vi.fn()} />);
  click('Load local save');
  click('Fit the sun spindle');
  expect(screen.getByText('Hush field in Spindle Chamber · 3 turns left')).toBeTruthy();
  expect(screen.getByText(/Spindle winding up/)).toBeTruthy();
  click('Rest in the emergency alcove');
  expect(screen.getByText(/Emergency alcove · Listen or leave cover safely/)).toBeTruthy();
  expect(screen.getByText('The hush field softened the spindle hum.')).toBeTruthy();
  click('Leave room cover');click('Wait a turn');
  expect(screen.getByText('The hush field faded in Spindle Chamber.')).toBeTruthy();
  expect(screen.queryByRole('button',{name:'Place hush field'})).toBeNull();
  page.unmount();
});

it('plays only the observed spindle cues, not unrelated reports or hidden threat signals',()=>{
  expect(spindleCue([{code:'power',text:'Lit'}])).toBeNull();
  expect(spindleCue([{code:'spindleWarning',text:'Next turn'}])).toBe('wind');
  expect(spindleCue([{code:'spindleHum',text:'Audible'}])).toBe('hum');
  expect(spindleCue([{code:'spindleMuffled',text:'Muffled'}])).toBe('muffled');
  expect(spindleCue([{code:'contact',text:'Strain'}])).toBeNull();
});

it('loads an RC14 browser save and completes through the old rules',()=>{
  const move=(room:string)=>({type:'move',room});
  const saveKey='blackout-legacy-test';
  localStorage.setItem(saveKey,JSON.stringify({version:1,scenario:'nightglass',seed:0,companion:'spotter',
    orders:[move('rotunda'),move('locker'),{type:'interact'},move('dynamo'),{type:'interact'}]}));
  render(<BlackoutActivity saveKey={saveKey} onExit={vi.fn()} />);
  click('Load local save');
  expect(screen.getByRole('heading',{name:'Spindle Chamber'})).toBeTruthy();
  expect(screen.queryByText(/Spindle winding up/)).toBeNull();
  expect(screen.queryByRole('button',{name:'Rest in the emergency alcove'})).toBeNull();
  for(const name of ['Index Stacks','Read the prism index','Prism Threshold','Nightglass Vault','Lift the Nightglass lens',
    'Return Lift','Departure Dock','Depart with the lens'])click(name);
  expect(screen.getByRole('heading',{name:'Extraction complete'})).toBeTruthy();
  click('Save');
  const save=JSON.parse(localStorage.getItem(saveKey)!);
  expect(save.version).toBe(1);
  expect(save.orders).toHaveLength(13);
});
