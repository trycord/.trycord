// @vitest-environment jsdom
import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { AetherGameStage } from '../../src/features/activities/AetherGameStage';

afterEach(cleanup);
it('keeps the renderer mounted while a game screen blocks play input',()=>{
  const stage=(screen?:React.ReactNode)=> <AetherGameStage title="Test game"
    scene={<canvas aria-label="World"/>} hud={<button>Act</button>} screen={screen}/>;
  const view=render(stage());
  const world=view.getByLabelText('World');
  const controls=view.getByRole('button',{name:'Act'});
  expect(world.closest('[inert]')).toBeNull();
  view.rerender(stage(<button>Resume</button>));
  expect(view.getByLabelText('World')).toBe(world);
  expect(world.closest('[inert]')).not.toBeNull();
  expect(controls.closest('[inert]')).not.toBeNull();
  expect(view.getByRole('button',{name:'Resume'}).closest('[inert]')).toBeNull();
  view.rerender(stage());
  expect(view.getByLabelText('World')).toBe(world);
  expect(world.closest('[inert]')).toBeNull();
});
it('sends Escape to the game, unless the active control owns it',()=>{
  const onEscape=vi.fn();
  const view=render(<AetherGameStage title="Test game" onEscape={onEscape}
    hud={<><button>Play</button><button onKeyDown={event=>event.preventDefault()}>Selector</button></>}/>);
  fireEvent.keyDown(view.getByRole('button',{name:'Play'}),{key:'Escape'});
  fireEvent.keyDown(view.getByRole('button',{name:'Selector'}),{key:'Escape'});
  expect(onEscape).toHaveBeenCalledTimes(1);
});
