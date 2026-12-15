// @vitest-environment jsdom
import {cleanup,fireEvent,render,screen} from '@testing-library/react';
import {afterEach,expect,it,vi} from 'vitest';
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
  expect(screen.getByText('The hush field softened the sound in Spindle Chamber.')).toBeTruthy();
  click('Wait a turn');click('Wait a turn');click('Wait a turn');
  expect(screen.getByText('The hush field faded in Spindle Chamber.')).toBeTruthy();
  expect(screen.queryByRole('button',{name:'Place hush field'})).toBeNull();
  page.unmount();
});
