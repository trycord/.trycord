// @vitest-environment jsdom
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import RelayTouch, { RelayTouchLayout, relayStickVector, relayMoveAxes, useRelayTouch } from '../../src/features/activities/RelayTouch';
import { useRelayPreference } from '../../src/features/activities/RelayGameViewport';

afterEach(()=>{cleanup();localStorage.clear();});

it('gives left-handed players actions first on the left and persists the setting across views',()=>{
  const move=vi.fn(), fire=vi.fn(), jump=vi.fn();
  function View(){
    const [left,setLeft]=useRelayPreference('touch.leftHanded',false);
    return <><RelayTouchLayout leftHanded={left} onChange={setLeft}/>
      <RelayTouch leftHanded={left} move={move} tag={fire} jump={jump}/></>;
  }
  let view=render(<View/>);
  const controls=()=>Array.from(view.container.querySelector('.tc-relay-touch')!.children).map(el=>el.getAttribute('aria-label')||el.textContent);
  expect(controls()).toEqual(['Movement thumbstick','JumpFire']);
  fireEvent.click(view.getByRole('checkbox',{name:'Left-handed touch controls'}));
  expect(controls()).toEqual(['JumpFire','Movement thumbstick']);
  view.unmount();
  view=render(<View/>);
  expect((view.getByRole('checkbox',{name:'Left-handed touch controls'}) as HTMLInputElement).checked).toBe(true);
  expect(controls()).toEqual(['JumpFire','Movement thumbstick']);
  fireEvent.click(view.getByRole('button',{name:'Fire'}));
  fireEvent.click(view.getByRole('button',{name:'Jump'}));
  expect(fire).toHaveBeenCalledOnce();
  expect(jump).toHaveBeenCalledOnce();
});

function mockStick(stick:HTMLElement) {
  stick.getBoundingClientRect=()=>({width:100,height:100,x:0,y:0,left:0,right:100,top:0,bottom:100,toJSON(){return {};}} as DOMRect);
}
function pointer(target:HTMLElement,type:string,x:number,y:number,id=6,pointerType='touch') {
  fireEvent(target,new PointerEvent(type,{bubbles:true,cancelable:true,pointerType,pointerId:id,clientX:x,clientY:y}));
}
it('has a radial dead zone and preserves analog speed with bounded diagonal movement',()=>{
  expect(relayStickVector(3,3,36)).toEqual({right:0,forward:0});
  expect(relayStickVector(18,0,36).right).toBeCloseTo(.40476);
  const a=relayStickVector(100,-100,36);
  expect(Math.hypot(a.right,a.forward)).toBeCloseTo(1);
  expect(a.right).toBeCloseTo(a.forward);
  expect(relayMoveAxes(new Set(['a']),a)).toEqual({right:-1,forward:0});
  expect(relayMoveAxes(new Set(),a)).toEqual(a);
});
it('supports diagonals, ignores a second touch, and releases on capture loss',()=>{
  const move=vi.fn();
  const view=render(<RelayTouch move={move} tag={vi.fn()}/>);
  const stick=view.getByRole('group',{name:'Movement thumbstick'});
  mockStick(stick);
  pointer(stick,'pointerdown',45,70);
  pointer(stick,'pointermove',65,50);
  expect(move.mock.lastCall?.[0].right).toBeGreaterThan(.4);
  expect(move.mock.lastCall?.[0].forward).toBeGreaterThan(.4);
  pointer(stick,'pointerdown',10,10,7);
  pointer(stick,'pointermove',90,75,7);
  expect(move).toHaveBeenCalledTimes(1);
  pointer(stick,'lostpointercapture',65,50);
  expect(move).toHaveBeenLastCalledWith({right:0,forward:0});
});
it('releases movement when iOS rejects capture and the finger leaves',()=>{
  const move=vi.fn();
  const view=render(<RelayTouch move={move} tag={vi.fn()}/>);
  const stick=view.getByRole('group',{name:'Movement thumbstick'});
  mockStick(stick);
  stick.setPointerCapture=()=>{throw new Error('capture rejected');};
  stick.hasPointerCapture=()=>false;
  pointer(stick,'pointerdown',45,65);
  pointer(stick,'pointermove',5,65);
  fireEvent(stick,new PointerEvent('pointerout',{bubbles:true,pointerType:'touch',pointerId:6}));
  expect(move.mock.calls).toEqual([[{right:-1,forward:0}],[{right:0,forward:0}]]);
});

it('uses capability, orientation and the active pointer instead of treating narrow desktops as phones',()=>{
  let portrait=true, coarse=false, fine=true;
  const originals=Object.getOwnPropertyDescriptor(window,'matchMedia');
  const points=Object.getOwnPropertyDescriptor(navigator,'maxTouchPoints');
  Object.defineProperty(navigator,'maxTouchPoints',{configurable:true,value:3});
  Object.defineProperty(window,'matchMedia',{configurable:true,value:(query:string)=>({
    get matches(){return query.includes('orientation')?portrait:query.includes('coarse')?coarse:fine;},
  })});
  try {
    function View(){
      const ui=useRelayTouch();
      return <section data-game-viewport><button type="button">{ui.locked?'Rotate':ui.touch?'Touch':'Desktop'}</button></section>;
    }
    const view=render(<View/>);
    const input=(pointerType:string)=>fireEvent(view.getByRole('button'),new PointerEvent('pointerdown',{bubbles:true,pointerType}));
    expect(view.getByRole('button').textContent).toBe('Desktop');
    input('touch');
    expect(view.getByRole('button').textContent).toBe('Rotate');
    portrait=false;
    act(()=>{window.dispatchEvent(new Event('resize'));});
    expect(view.getByRole('button').textContent).toBe('Touch');
    input('mouse');
    expect(view.getByRole('button').textContent).toBe('Desktop');
    view.unmount();
    fine=false;
    const touchOnly=render(<View/>);
    expect(touchOnly.getByRole('button').textContent).toBe('Touch');
  } finally {
    if(points)Object.defineProperty(navigator,'maxTouchPoints',points);
    else Reflect.deleteProperty(navigator,'maxTouchPoints');
    if(originals)Object.defineProperty(window,'matchMedia',originals);
    else Reflect.deleteProperty(window,'matchMedia');
  }
});

it('releases active movement if the touch overlay is removed',()=>{
  const move=vi.fn();
  const view=render(<RelayTouch move={move} tag={vi.fn()}/>);
  const stick=view.getByRole('group',{name:'Movement thumbstick'});
  mockStick(stick);
  pointer(stick,'pointerdown',25,25);
  pointer(stick,'pointermove',66,25);
  view.unmount();
  expect(move.mock.calls).toEqual([[{right:1,forward:0}],[{right:0,forward:0}]]);
});
