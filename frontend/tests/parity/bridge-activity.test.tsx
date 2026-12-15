// @vitest-environment jsdom
import {act, cleanup, fireEvent, render,screen,within} from '@testing-library/react';
import {afterEach,expect,it,vi} from 'vitest';
import BridgeActivity from '../../src/features/activities/BridgeActivity';

afterEach(()=>{cleanup();vi.useRealTimers();});

it('launches, validates crew dependencies, pauses, completes a real rescue and exits',()=>{
  vi.useFakeTimers();
  const exit=vi.fn();
  render(<BridgeActivity onExit={exit}/>);
  fireEvent.click(screen.getByRole('button',{name:'Launch rescue'}));
  expect((screen.getByRole('button',{name:'intercept'}) as HTMLButtonElement).disabled).toBe(true);
  act(()=>vi.advanceTimersByTime(2000));
  expect((screen.getByRole('button',{name:'intercept'}) as HTMLButtonElement).disabled).toBe(false);
  fireEvent.click(screen.getByRole('button',{name:'intercept'}));
  fireEvent.click(screen.getByRole('button',{name:'engineering Crew'}));
  expect(within(screen.getByRole('region',{name:'engineering station'})).getByText(/Reactor capacity/)).toBeTruthy();
  fireEvent.click(screen.getByRole('button',{name:'Pause'}));
  expect(screen.getByText('Flight paused')).toBeTruthy();
  act(()=>vi.advanceTimersByTime(120000));
  expect(screen.getByText('Flight paused')).toBeTruthy();
  fireEvent.change(screen.getByLabelText('captain'),{target:{value:'crew'}});
  fireEvent.click(screen.getByRole('button',{name:'Resume'}));
  act(()=>vi.advanceTimersByTime(70000));
  expect(screen.getByText('Survivors delivered')).toBeTruthy();
  fireEvent.click(screen.getByRole('button',{name:'Leave activity'}));
  expect(exit).toHaveBeenCalledOnce();
});
