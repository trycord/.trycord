// @vitest-environment jsdom
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import Blackout from '../../src/features/activities/BlackoutActivity';
import Velocity from '../../src/features/activities/VelocityActivity';
import { createActivityRenderBudget } from '../../src/features/activities/clientRenderQuality';

vi.mock('../../src/features/activities/clientWorldRenderer', () => ({
  paintClientWorld: vi.fn(), onClientWorldLost: () => () => {}, disposeClientWorld: vi.fn(),
}));

function fakeSurface() {
  let seq=0, callbacks=new Map<number, FrameRequestCallback>();
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation(fn => { callbacks.set(++seq,fn); return seq; });
  vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(id => { callbacks.delete(id); });
  vi.spyOn(HTMLCanvasElement.prototype, 'clientWidth', 'get').mockReturnValue(800);
  vi.spyOn(HTMLCanvasElement.prototype, 'clientHeight', 'get').mockReturnValue(520);
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    fillRect: vi.fn(), createLinearGradient: () => ({ addColorStop: vi.fn() }),
  } as unknown as CanvasRenderingContext2D);
  return (now = 16) => act(() => {
    const queue=[...callbacks.values()]; callbacks.clear(); queue.forEach(fn=>fn(now));
  });
}
afterEach(() => { cleanup(); vi.restoreAllMocks(); localStorage.clear(); });

it('Blackout uses the selected resolution in the playable observatory; Medium keeps the old size', () => {
  const frame=fakeSurface(), page=render(<Blackout saveKey="demo" onExit={()=>{}}/>);
  fireEvent.click(page.getByRole('button',{name:'Enter the observatory'}));
  frame();
  const surface=()=>page.getByLabelText('First-person Nightglass observatory') as HTMLCanvasElement;
  expect(surface().width).toBe(800);
  fireEvent.click(page.getByRole('button',{name:'Menu'}));
  fireEvent.change(page.getByLabelText('Graphics'),{target:{value:'potato'}});
  fireEvent.click(page.getByRole('button',{name:'Resume'}));
  frame();
  expect(surface().width).toBe(463);
  expect(page.getByText(/Turn 0 ·/)).toBeTruthy();
});

it('Velocity applies graphics from pause without creating a new race', () => {
  const frame=fakeSurface(), page=render(<Velocity onExit={()=>{}}/>);
  expect((page.getByLabelText('Graphics') as HTMLSelectElement).value).toBe('medium');
  fireEvent.click(page.getByRole('button',{name:'Start race'}));
  frame();
  const surface=page.getByLabelText('Three-dimensional race circuit') as HTMLCanvasElement;
  expect(surface.width).toBe(728);
  fireEvent.click(page.getByRole('button',{name:'Pause'}));
  fireEvent.change(page.getByLabelText('Graphics'),{target:{value:'potato'}});
  frame();
  expect(surface.width).toBe(421);
  fireEvent.click(page.getByRole('button',{name:'Resume race'}));
  frame();
  expect(surface.width).toBe(421);
  expect(localStorage.getItem('trycord.velocity.graphics.v1')).toBe('potato');
  expect(localStorage.getItem('trycord.blackout.graphics.v1')).toBeNull();
});

it('Adaptive ignores idle frames and lowers sustained moving frame cost', () => {
  const budget=createActivityRenderBudget();
  expect(budget.factor('medium',16,true)).toBe(1);
  for(let i=0;i<30;i++) expect(budget.factor('adaptive',50,false)).toBe(1);
  budget.factor('adaptive',50,true);
  for(let i=0;i<12;i++) budget.factor('adaptive',50,true);
  expect(budget.factor('adaptive',50,true)).toBeLessThan(1);
  expect(budget.factor('medium',50,true)).toBe(1);
});


it('Velocity continues accelerating when one of two held throttle keys is released', () => {
  const frame=fakeSurface(), page=render(<Velocity onExit={()=>{}}/>);
  let now=performance.now();
  vi.spyOn(performance,'now').mockImplementation(()=>now);
  fireEvent.click(page.getByRole('button',{name:'Start race'}));
  const surface=page.getByLabelText('Three-dimensional race circuit');
  const speed=()=>Number(page.container.querySelector('.tc-velocity-speed strong')?.textContent);
  frame(now);
  fireEvent.keyDown(surface,{key:'w'});
  fireEvent.keyDown(surface,{key:'ArrowUp'});
  for(let i=0;i<5;i++){now+=100;frame(now);}
  const before=speed();
  expect(before).toBeGreaterThan(0);
  fireEvent.keyUp(surface,{key:'w'});
  for(let i=0;i<5;i++){now+=100;frame(now);}
  expect(speed()).toBeGreaterThan(before);
});
