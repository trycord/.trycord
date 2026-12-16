import { expect, it, vi } from 'vitest';
import type { PointerEvent } from 'react';
import { createClientHeldActions } from '../../src/features/activities/clientHeldActions';

it('keeps duplicate keyboard aliases and a simultaneous touch held independently', () => {
  const keys=createClientHeldActions<'throttle'|'left'>();
  keys.press('w','throttle'); keys.press('w','throttle'); keys.press('arrowup','throttle');
  keys.press(10,'throttle'); keys.press(11,'left');
  expect([...keys]).toEqual(['throttle','left']);
  keys.release('w'); keys.release('arrowup'); keys.release('w');
  expect(keys.has('throttle')).toBe(true);
  keys.clearPointer();
  expect(keys.size).toBe(0);
});

it('cancels only the matching contact, even on a failed capture', () => {
  const keys=createClientHeldActions<'forward'>(), changed=vi.fn();
  const hold=keys.bindPointer('forward',changed);
  const event=(id:number)=>({
    pointerId:id, pointerType:'touch', button:0, preventDefault:vi.fn(),
    currentTarget:{setPointerCapture:()=>{throw Error('not supported');},hasPointerCapture:()=>false},
  }) as unknown as PointerEvent<HTMLButtonElement>;
  hold.onPointerDown(event(1)); hold.onPointerDown(event(2)); keys.press('w','forward');
  keys.clearKeyboard(); hold.onPointerCancel(event(1)); hold.onLostPointerCapture(event(1));
  expect(keys.has('forward')).toBe(true);
  hold.onPointerLeave(event(2)); expect(keys.has('forward')).toBe(false);
  expect(changed).toHaveBeenCalledTimes(2);
});

it('consumes recovery without changing other actions, and clears both sources when paused', () => {
  const keys=createClientHeldActions<'left'|'recover'>();
  keys.press('a','left'); keys.press('r','recover'); keys.press(9,'left');
  keys.consume('recover'); expect([...keys]).toEqual(['left']);
  keys.clear(); expect(keys.size).toBe(0);
});
