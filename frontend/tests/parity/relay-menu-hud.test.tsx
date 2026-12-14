// @vitest-environment jsdom
import { useRef } from 'react';
import { cleanup, fireEvent, render, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import RelayGameViewport, { useRelayMenu } from '../../src/features/activities/RelayGameViewport';
import { PracticeHud, VersusHud } from '../../src/features/activities/RelayHud';

afterEach(cleanup);

it('keeps actionable settings behind the game menu and resumes a live match rather than restarting it', () => {
  const played = vi.fn(), resume = vi.fn();
  function Fixture() {
    const canvas = useRef<HTMLCanvasElement>(null);
    const menu = useRelayMenu();
    return <RelayGameViewport title="Relay · Team Tag" mode="Team Tag" menu={menu} canvas={canvas}
      stage={<canvas ref={canvas} tabIndex={0} />} landscape={false} touch={false} retro={false} mouseAim={false}
      reducedMotion={false} highContrast={false} onPlay={played} onResume={resume} onExit={vi.fn()}
      settings={[{label:'Controls',content:<label><input type="checkbox" />Capture mouse</label>}]}
      help={<p>Move with WASD.</p>} hud={<VersusHud score={{ember:2,frost:1,seconds:61}} />} />;
  }
  const view = render(<Fixture />);
  expect(view.queryByRole('checkbox', {name:'Capture mouse'})).toBeNull();
  fireEvent.click(view.getByRole('button',{name:'Play'}));
  expect(played).toHaveBeenCalledOnce();
  const hud = view.getByLabelText('Match score and time');
  expect(within(hud).getByLabelText('61 seconds remaining').textContent).toBe('1:01');
  fireEvent.keyDown(view.getByRole('button',{name:'Menu'}),{key:'Escape'});
  expect(view.getByText('Your controls are paused. The match is still running.')).toBeTruthy();
  fireEvent.click(view.getByRole('button',{name:'Settings'}));
  expect(view.getByRole('checkbox',{name:'Capture mouse'})).toBeTruthy();
  fireEvent.keyDown(view.getByRole('checkbox',{name:'Capture mouse'}),{key:'Escape'});
  fireEvent.click(view.getByRole('button',{name:'Resume'}));
  expect(played).toHaveBeenCalledOnce();
  expect(resume).toHaveBeenCalledOnce();
  expect(view.queryByRole('checkbox', {name:'Capture mouse'})).toBeNull();
});

it('formats a low practice clock without making it a ticking live announcement', () => {
  const view = render(<PracticeHud hit={2} total={5} seconds={8} />);
  const time = view.getByLabelText('8 seconds remaining');
  expect(time.textContent).toBe('0:08');
  expect(time.getAttribute('data-low')).toBe('true');
  expect(time.closest('[aria-live]')).toBeNull();
});

it('applies HUD and reticle choices to gameplay and restores them on a new mount', () => {
  localStorage.clear();
  function Fixture() {
    const canvas = useRef<HTMLCanvasElement>(null);
    const menu = useRelayMenu();
    return <RelayGameViewport title="Relay Practice" mode="Practice" menu={menu} canvas={canvas}
      stage={<canvas ref={canvas} tabIndex={0} />} landscape={false} touch={false} retro={false} mouseAim={false}
      reducedMotion={false} highContrast={false} onPlay={vi.fn()} onExit={vi.fn()}
      settings={[{label:'Interface',content:<p>Existing interface controls</p>}]}
      help={<p>Move with WASD.</p>} hud={<PracticeHud hit={0} total={5} seconds={30}/>}/>;
  }
  const view = render(<Fixture />);
  fireEvent.click(view.getByRole('button', {name:'Settings'}));
  expect(view.getByText('Existing interface controls')).toBeTruthy();
  fireEvent.change(view.getByRole('slider',{name:'HUD scale'}), { target:{value:'125'} });
  fireEvent.change(view.getByRole('slider',{name:'HUD opacity'}), { target:{value:'55'} });
  fireEvent.change(view.getByRole('combobox',{name:'Crosshair shape'}), { target:{value:'ring'} });
  fireEvent.change(view.getByRole('combobox',{name:'Crosshair color'}), { target:{value:'mint'} });
  expect(view.getByRole('slider',{name:'HUD opacity'}).getAttribute('aria-valuetext')).toBe('55%');
  view.unmount();
  const next = render(<Fixture />);
  fireEvent.click(next.getByRole('button',{name:'Play'}));
  const hud = next.container.querySelector<HTMLElement>('.tc-game-hud');
  expect(hud?.style.getPropertyValue('--relay-hud-scale')).toBe('1.25');
  expect(hud?.style.getPropertyValue('--relay-hud-opacity')).toBe('0.55');
  expect(next.container.querySelector('.tc-game-crosshair[data-shape="ring"][data-color="mint"]')).toBeTruthy();
  localStorage.clear();
});
