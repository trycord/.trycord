// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, within } from '@testing-library/react';

const calls = vi.hoisted(() => ({ load: vi.fn(), subscribe: vi.fn(), current: vi.fn(), media: vi.fn() }));
vi.mock('../../src/platform/channels', () => ({ loadChannels: calls.load }));
vi.mock('../../src/platform/legacy', () => ({
  mediaUrl: calls.media,
  voiceSession: { subscribe: calls.subscribe, current: calls.current },
  createIcon: () => document.createElementNS('http://www.w3.org/2000/svg', 'svg'),
}));

import { ChannelOccupants, observeChannelOccupants } from '../../src/features/voice/ChannelOccupants';
import type { ChannelRow } from '../../src/platform/api';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.resetAllMocks();
});

const voice: ChannelRow = { id: 'voice-1', name: 'Lounge', type: 'voice',
  participants: [{ userId: 'ana', username: 'ana', displayName: 'Ana', muted: true }] };

describe('voice channel occupants', () => {
  it('shows names and mute status under a voice room, not under text or empty rooms', () => {
    const view = render(<ChannelOccupants channel={voice} />);
    const list = within(view.getByRole('list', { name: 'People in Lounge' }));
    expect(list.getByText('Ana')).toBeTruthy();
    expect(list.getByRole('img', { name: 'Muted' })).toBeTruthy();
    view.rerender(<ChannelOccupants channel={{ ...voice, participants: [] }} />);
    expect(view.queryByRole('list')).toBeNull();
    view.rerender(<ChannelOccupants channel={{ ...voice, type: 'text' }} />);
    expect(view.queryByRole('list')).toBeNull();
  });

  it('refreshes one community at a time, skips hidden documents, and reacts to a local join', async () => {
    vi.useFakeTimers();
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
    const cancel = vi.fn();
    let onLocalChange = () => {};
    calls.subscribe.mockImplementation(listener => { onLocalChange = listener; return cancel; });
    calls.current.mockReturnValue({ joined: false });
    calls.load.mockResolvedValue({ channels: [voice] });
    const updated = vi.fn();
    const stop = observeChannelOccupants('community', updated);
    try {
      await vi.advanceTimersByTimeAsync(10_000);
      expect(calls.load).toHaveBeenCalledExactlyOnceWith('community', true);
      expect(updated).toHaveBeenLastCalledWith({ channels: [voice] });
      visibility.mockReturnValue('hidden');
      await vi.advanceTimersByTimeAsync(10_000);
      expect(calls.load).toHaveBeenCalledTimes(1);
      visibility.mockReturnValue('visible');
      calls.current.mockReturnValue({ joined: true, channel: { id: voice.id } });
      calls.load.mockResolvedValue({ channels: [{ ...voice, participants: [] }] });
      onLocalChange();
      await vi.advanceTimersByTimeAsync(0);
      expect(calls.load).toHaveBeenCalledTimes(2);
      expect(updated).toHaveBeenLastCalledWith({ channels: [{ ...voice, participants: [] }] });
    } finally { stop(); }
    await vi.advanceTimersByTimeAsync(10_000);
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(calls.load).toHaveBeenCalledTimes(2);
  });
});
