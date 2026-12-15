// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, within } from '@testing-library/react';

const request = vi.hoisted(() => vi.fn());
vi.mock('../../src/platform/api', () => ({ request }));
vi.mock('../../src/features/activities/RelayTouch', () => ({
  LandscapePrompt: () => null,
  useRelayTouch: () => ({ locked: false, touch: false }),
}));

import RelayQuickPlay from '../../src/features/activities/RelayQuickPlay';
const url = '/api/voice/relay/quick-play';
const base = { viewerId: 'viewer', queued: false, room: null, matchId: null };
afterEach(() => { cleanup(); request.mockReset(); });

it('keeps the same human-first queue and only discloses an available fallback from the server', async () => {
  request.mockResolvedValueOnce({ ...base, queued: true, botFallback: true });
  const view = render(<RelayQuickPlay onClose={vi.fn()} onEnter={vi.fn()} />);
  expect(view.queryByText(/training bot may/i)).toBeNull();
  fireEvent.click(view.getByRole('button', { name: 'Find opponent' }));
  const status = await view.findByText('Looking for a human opponent…');
  expect(status.closest('[role="status"]')).toBe(view.getByRole('status'));
  expect(view.getByText(/training bot may/i)).toBeTruthy();
  expect(request).toHaveBeenLastCalledWith('POST', url, expect.objectContaining({ body: { action: 'join' } }));
  expect(view.queryByRole('button', { name: 'Enter training match' })).toBeNull();
});

it('names a paired training bot without presenting it as human, and still allows declining', async () => {
  request.mockResolvedValueOnce({ ...base, room: 'room', matchId: 'match', opponentKind: 'bot' });
  request.mockResolvedValueOnce(base);
  const view = render(<RelayQuickPlay onClose={vi.fn()} onEnter={vi.fn()} />);
  fireEvent.click(view.getByRole('button', { name: 'Find opponent' }));
  const label = await view.findByText('Training bot', { exact: true });
  expect(within(label.closest('[role="status"]') as HTMLElement).getByText(/not a person/i)).toBeTruthy();
  expect(view.getByRole('button', { name: 'Enter training match' })).toBeTruthy();
  fireEvent.click(view.getByRole('button', { name: 'Decline match' }));
  await view.findByRole('button', { name: 'Find opponent' });
  expect(request).toHaveBeenLastCalledWith('POST', url, expect.objectContaining({ body: { action: 'leave' } }));
});

it('supports a paired older response without assuming a bot', async () => {
  request.mockResolvedValueOnce({ ...base, room: 'room', matchId: 'match' });
  const view = render(<RelayQuickPlay onClose={vi.fn()} onEnter={vi.fn()} />);
  fireEvent.click(view.getByRole('button', { name: 'Find opponent' }));
  await view.findByRole('button', { name: 'Enter match' });
  expect(view.queryByText('Training bot', { exact: true })).toBeNull();
});

it('leaves the queue before going back to the Relay menu',async()=>{
  request.mockResolvedValueOnce({...base,queued:true});
  request.mockResolvedValueOnce(base);
  const close=vi.fn();
  const view=render(<RelayQuickPlay onClose={close} onEnter={vi.fn()} />);
  fireEvent.click(view.getByRole('button',{name:'Find opponent'}));
  await view.findByText('Looking for a human opponent…');
  fireEvent.click(view.getByRole('button',{name:'Back to Relay menu'}));
  await view.findByRole('button',{name:'Find opponent'});
  expect(request).toHaveBeenLastCalledWith('POST',url,expect.objectContaining({body:{action:'leave'}}));
  expect(close).toHaveBeenCalledOnce();
});
