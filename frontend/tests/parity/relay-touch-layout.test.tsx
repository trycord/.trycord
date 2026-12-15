// @vitest-environment jsdom
import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import RelayTouch, { RelayTouchLayout } from '../../src/features/activities/RelayTouch';
import { useRelayPreference } from '../../src/features/activities/RelayGameViewport';

afterEach(()=>{cleanup();localStorage.clear();});

it('gives left-handed players actions first on the left and persists the setting across views',()=>{
  const move=vi.fn(), fire=vi.fn(), jump=vi.fn();
  function View(){
    const [left,setLeft]=useRelayPreference('touch.leftHanded',false);
    return <><RelayTouchLayout leftHanded={left} onChange={setLeft}/>
      <RelayTouch leftHanded={left} change={move} tag={fire} jump={jump}/></>;
  }
  let view=render(<View/>);
  const buttons=()=>view.getAllByRole('button').map(button=>button.getAttribute('aria-label')||button.textContent);
  expect(buttons()).toEqual(['Move forward','Move left','Move back','Move right','Jump','Fire']);
  fireEvent.click(view.getByRole('checkbox',{name:'Left-handed touch controls'}));
  expect(buttons()).toEqual(['Jump','Fire','Move forward','Move left','Move back','Move right']);
  view.unmount();
  view=render(<View/>);
  expect((view.getByRole('checkbox',{name:'Left-handed touch controls'}) as HTMLInputElement).checked).toBe(true);
  expect(buttons().slice(0,2)).toEqual(['Jump','Fire']);
  fireEvent.click(view.getByRole('button',{name:'Fire'}));
  fireEvent.click(view.getByRole('button',{name:'Jump'}));
  expect(fire).toHaveBeenCalledOnce();
  expect(jump).toHaveBeenCalledOnce();
});

it('does not strand movement when a browser rejects pointer capture',()=>{
  const move=vi.fn();
  const view=render(<RelayTouch change={move} tag={vi.fn()}/>);
  const right=view.getByRole('button',{name:'Move right'});
  right.setPointerCapture=()=>{throw new Error('capture rejected');};
  right.hasPointerCapture=()=>false;
  fireEvent.pointerDown(right,{pointerId:6});
  fireEvent.pointerLeave(right,{pointerId:6});
  expect(move.mock.calls).toEqual([['d',true],['d',false]]);
  fireEvent.keyDown(right,{key:' '});
  fireEvent.keyUp(right,{key:' '});
  expect(move.mock.calls.slice(-2)).toEqual([['d',true],['d',false]]);
});
