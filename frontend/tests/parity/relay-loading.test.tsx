// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import RelayLoading from '../../src/features/activities/RelayLoading';
import RelayQuickPlay from '../../src/features/activities/RelayQuickPlay';
import { VersusHud } from '../../src/features/activities/RelayHud';
import { loadingView } from '../../src/app/RouteLoading';
import * as Api from '../../src/platform/api';

vi.mock('../../src/features/activities/RelayTouch', () => ({
  useRelayTouch: () => ({ locked: false }),
  LandscapePrompt: () => null,
}));

afterEach(() => { cleanup(); vi.restoreAllMocks(); });
it('uses an accessible status without invented progress on Relay launch routes', () => {
  expect(loadingView('/home/relay')).toBe('relay');
  expect(loadingView('/server/a/channel/b/relay/practice')).toBe('relay');
  expect(loadingView('/home/activities')).not.toBe('relay');
  render(<RelayLoading stage="launch" frame />);
  expect(screen.getByRole('status').textContent).toContain('Opening Relay');
  expect(screen.queryByRole('progressbar')).toBeNull();
});
it('changes from a pending queue request to a server-confirmed waiting state', async () => {
  let complete!: (value: unknown) => void;
  vi.spyOn(Api,'request').mockImplementation(<T,>() => new Promise<T>(resolve => { complete=value=>resolve(value as T); }));
  render(<RelayQuickPlay onClose={vi.fn()} onEnter={vi.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: 'Find opponent' }));
  expect(screen.getByRole('status').textContent).toContain('Joining the queue');
  await act(async () => complete({ viewerId:'test', queued:true, room:null, matchId:null }));
  expect(screen.getByRole('status').textContent).toContain('Looking for a human opponent');
  expect(screen.getByRole('button', { name:'Leave queue' })).toBeTruthy();
});
it('distinguishes connecting, waiting for another player, and a synced match', () => {
  const view=render(<VersusHud score={null} />);
  expect(screen.getByRole('status').textContent).toContain('Connecting to the arena');
  view.rerender(<VersusHud score={{ ember:0,frost:0,seconds:10,waiting:true }} />);
  expect(screen.getByRole('status').textContent).toContain('Waiting for the other player');
  view.rerender(<VersusHud score={{ ember:0,frost:0,seconds:10 }} />);
  expect(screen.queryByRole('status')).toBeNull();
  expect(screen.getByLabelText('Match score and time')).toBeTruthy();
});
