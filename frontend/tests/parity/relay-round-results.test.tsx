// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, within } from '@testing-library/react';
import RelayRoundResults from '../../src/features/activities/RelayRoundResults';

afterEach(cleanup);

it('shows actual practice score and remaining time and delegates replay/exit', () => {
  const exit = vi.fn(), replay = vi.fn();
  const view = render(<RelayRoundResults result={{kind:'practice',hit:4,total:7,secondsLeft:8,mapName:'Signal Ring'}}
    onExit={exit} onReplay={replay} exitLabel="Close practice" />);
  const region = within(view.getByRole('region',{name:'Practice complete'}));
  expect(region.getByText('Targets tagged')).toBeTruthy();
  const heading = region.getByRole('heading', { name: 'Practice complete', description: '4 of 7 targets tagged.' });
  expect(heading.tabIndex).toBe(-1);
  expect(region.getByRole('button',{name:'Close practice'}).hasAttribute('data-relay-results-exit')).toBe(true);
  expect(region.getByText('of 7').parentElement?.textContent).toBe('4 of 7');
  expect(region.getByText('0:08')).toBeTruthy();
  fireEvent.click(region.getByRole('button',{name:'Practice again'}));
  fireEvent.click(region.getByRole('button',{name:'Close practice'}));
  expect(replay).toHaveBeenCalledOnce();
  expect(exit).toHaveBeenCalledOnce();
});

it('does not infer the result from team totals when the server does not report it', () => {
  const replay = vi.fn(), exit = vi.fn();
  const base = {kind:'versus' as const,ember:3,frost:8};
  const view = render(<RelayRoundResults result={{...base,winner:null}} onExit={exit} onReplay={replay}/>);
  expect(view.getByRole('heading',{name:'Match ended',description:'Final score: Ember 3, Frost 8.'})).toBeTruthy();
  expect(view.getByText('Ember score').nextElementSibling?.textContent).toBe('3');
  expect(view.getByText('Frost score').nextElementSibling?.textContent).toBe('8');
  expect(view.queryByText('Time remaining')).toBeNull();
  expect(view.queryByRole('button',{name:'Practice again'})).toBeNull();
  view.rerender(<RelayRoundResults result={{...base,winner:'draw'}} onExit={exit}/>);
  expect(view.getByRole('heading',{name:'Draw'})).toBeTruthy();
  view.rerender(<RelayRoundResults result={{...base,winner:'ember'}} onExit={exit}/>);
  expect(view.getByRole('heading',{name:'Ember wins'})).toBeTruthy();
});
