// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { VoiceSeat } from '../../src/platform/legacy';

const calls = vi.hoisted(() => ({
  voiceParticipants: vi.fn(), disconnectVoiceParticipant: vi.fn(), current: vi.fn(), subscribe: vi.fn(), callVisualLevel: vi.fn(() => 0),
  setMuted: vi.fn(), setDeafened: vi.fn(), capabilities: vi.fn(), canShareScreen: vi.fn(), startScreenShare: vi.fn(),
}));
vi.mock('../../src/platform/api', () => ({ Api: calls }));
vi.mock('../../src/platform/legacy', () => ({ voiceSession: calls, voiceStates: { connected: 'Connected' }, createIcon: () => document.createElementNS('http://www.w3.org/2000/svg', 'svg') }));
import { VoiceRoom } from '../../src/screens/VoiceRoom';

const seat: VoiceSeat = {
  channel: { id: 'testing-room' }, joined: true, listenOnly: false, muted: true, deafened: true,
  connection: 'connected', participants: [{ userId: 'me', speaking: true }, { userId: 'guest', speaking: true, muted: true }],
  inputs: [], outputs: [], inputDeviceId: '', outputDeviceId: '', canChooseOutput: false, sharing: false, sharedScreens: {},
};
const me = { userId: 'me', displayName: 'Alex' };
const guest = { userId: 'guest', displayName: 'Mara' };

function openRoom() {
  calls.current.mockReturnValue(seat);
  calls.subscribe.mockReturnValue(() => {});
  return render(<VoiceRoom serverId="community" channelId="testing-room" channelName="Studio" meId="me" canDisconnect />);
}

afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.resetAllMocks(); });

describe('Voice room controls and roster', () => {
  it('shows local mute/deafen immediately and keeps toggle labels stable', async () => {
    calls.voiceParticipants.mockResolvedValue([me, guest]);
    openRoom();
    expect((await screen.findByText('Alex')).parentElement?.textContent).toContain('Muted · Audio off');
    expect(screen.getByText('Mara').parentElement?.textContent).toContain('Muted');
    const mute = screen.getByRole('button', { name: 'Mute microphone' });
    const roomAudio = screen.getByRole('button', { name: 'Turn off room audio' });
    expect(mute.getAttribute('aria-pressed')).toBe('true');
    expect(roomAudio.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(mute);
    fireEvent.click(roomAudio);
    expect(calls.setMuted).toHaveBeenCalledWith(false);
    expect(calls.setDeafened).toHaveBeenCalledWith(false);
  });

  it('uses the existing meter and drops the listener when leaving the view', async () => {
    const off = vi.fn();
    calls.callVisualLevel.mockReturnValue(.6875);
    calls.current.mockReturnValue(seat);
    calls.subscribe.mockReturnValue(off);
    calls.voiceParticipants.mockResolvedValue([me]);
    const view = render(<VoiceRoom serverId="community" channelId="testing-room" channelName="Studio" meId="me" />);
    await screen.findByText('Alex');
    const renderer = view.container.querySelector<HTMLElement>('.eg-glow-window');
    expect(renderer?.getAttribute('aria-hidden')).toBe('true');
    expect(renderer?.style.getPropertyValue('--eg-call-energy')).toBe('0.6875');
    expect(calls.callVisualLevel).toHaveBeenCalledWith('testing-room');
    view.unmount();
    expect(off).toHaveBeenCalled();
  });

  it('uses the call gallery for real supplied screens and focuses a selected screen', async () => {
    const track = Object.assign(new EventTarget(), { readyState: 'live', muted: false });
    vi.stubGlobal('MediaStream', class { constructor(readonly tracks: MediaStreamTrack[]) {} });
    const stream = { getVideoTracks: () => [track] } as unknown as MediaStream;
    calls.current.mockReturnValue({ ...seat, sharedScreens: { guest: stream }, sharing: true, shareStream: stream });
    calls.subscribe.mockReturnValue(() => {});
    calls.voiceParticipants.mockResolvedValue([me, guest]);
    render(<VoiceRoom serverId="community" channelId="testing-room" channelName="Studio" meId="me" />);
    await screen.findByText('Screen shared by Mara');
    expect(screen.getAllByText('Live')).toHaveLength(2);
    fireEvent.click(screen.getAllByRole('button', { name: 'Focus screen' })[0]!);
    expect(screen.getAllByText('Live')).toHaveLength(1);
    expect(screen.getByRole('list', { name: 'Voice participants' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Back to gallery' }));
    expect(screen.getAllByText('Live')).toHaveLength(2);
  });

  it('offers capture only for an authorized mesh seat with sharing enabled', async () => {
    calls.current.mockReturnValue({ ...seat, provider: 'mesh' });
    calls.subscribe.mockReturnValue(() => {});
    calls.voiceParticipants.mockResolvedValue([me]);
    calls.capabilities.mockResolvedValue({ screenSharing: true });
    calls.canShareScreen.mockReturnValue(true);
    calls.startScreenShare.mockResolvedValue(seat);
    const props = { serverId: 'community', channelId: 'testing-room', channelName: 'Studio', meId: 'me' };
    const view = render(<VoiceRoom {...props} canStream />);
    fireEvent.click(await screen.findByRole('button', { name: 'Share screen' }));
    expect(calls.startScreenShare).toHaveBeenCalledOnce();
    calls.current.mockReturnValue({ ...seat, provider: 'cloudflare' });
    view.rerender(<VoiceRoom {...props} canStream />);
    expect(screen.queryByRole('button', { name: 'Share screen' })).toBeNull();
  });

  it('can retry a failed roster read without saying nobody is present', async () => {
    calls.voiceParticipants.mockRejectedValueOnce(new Error('Roster temporarily unavailable')).mockResolvedValue([me]);
    openRoom();
    await screen.findByRole('alert');
    expect(screen.queryByText(/Nobody is in here/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Retry room roster' }));
    expect(await screen.findByText('Alex')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('discards a stale roster response after a confirmed disconnect', async () => {
    let finishStaleRead: (value: [typeof guest]) => void = () => {};
    let startPendingRead!: () => void;
    const pending = new Promise<void>(resolve => { startPendingRead = resolve; });
    calls.voiceParticipants.mockResolvedValueOnce([guest])
      .mockImplementationOnce(() => new Promise(resolve => { finishStaleRead = resolve; startPendingRead(); }))
      .mockResolvedValue([]);
    calls.disconnectVoiceParticipant.mockResolvedValue({ disconnected: true });
    openRoom();
    await screen.findByRole('button', { name: 'Disconnect Mara' });
    await act(async () => { await pending; });
    fireEvent.click(screen.getByRole('button', { name: 'Disconnect Mara' }));
    const dialog = screen.getByRole('dialog', { name: 'Disconnect Mara?' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Disconnect participant' }));
    await screen.findByText(/Nobody is in here/);
    await act(async () => { finishStaleRead([guest]); });
    expect(screen.queryByText('Mara')).toBeNull();
  }, 9000);
});
