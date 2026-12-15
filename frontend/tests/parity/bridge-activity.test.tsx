// @vitest-environment jsdom
import {act, cleanup, fireEvent, render,screen} from '@testing-library/react';
import {afterEach,expect,it,vi} from 'vitest';
import BridgeActivity from '../../src/features/activities/BridgeActivity';

afterEach(()=>{cleanup();vi.unstubAllGlobals();});

it('launches, pauses, assigns unattended stations, completes a real rescue and exits',()=>{
  let callbacks=new Map<number,FrameRequestCallback>(),next=0,time=0;
  vi.stubGlobal('requestAnimationFrame',(fn:FrameRequestCallback)=>{callbacks.set(++next,fn);return next;});
  vi.stubGlobal('cancelAnimationFrame',(id:number)=>callbacks.delete(id));
  const advance=(count:number)=>act(()=>{
    for(let i=0;i<count;i++){
      const scheduled=callbacks; callbacks=new Map(); time+=1000/30;
      for(const callback of scheduled.values())callback(time);
    }
  });
  const exit=vi.fn();
  render(<BridgeActivity onExit={exit}/>);
  fireEvent.change(screen.getByLabelText('Helm'),{target:{value:'crew'}});
  fireEvent.click(screen.getByRole('button',{name:'Launch rescue'}));
  expect(screen.getByText('Recover the distress pod')).toBeTruthy();
  advance(90);
  fireEvent.keyDown(screen.getByRole('region',{name:'Bridge activity'}),{key:'Escape'});
  expect(screen.getByText('Flight paused')).toBeTruthy();
  advance(3000);
  expect(screen.getByText('Flight paused')).toBeTruthy();
  fireEvent.click(screen.getByRole('button',{name:'Resume'}));
  advance(700);
  expect(screen.getByText('Rescue complete')).toBeTruthy();
  fireEvent.click(screen.getByRole('button',{name:'Leave activity'}));
  expect(exit).toHaveBeenCalledOnce();
});
