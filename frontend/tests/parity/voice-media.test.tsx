// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { VoiceSeat } from '../../src/platform/legacy';

const calls = vi.hoisted(() => ({
  setInputDevice: vi.fn(), setOutputDevice: vi.fn(), refreshDevices: vi.fn(), enableMic: vi.fn(),
}));
vi.mock('../../src/platform/legacy', () => ({ voiceSession: calls }));
import { VoiceDevices, VoiceScreens } from '../../src/screens/VoiceMedia';

const seat: VoiceSeat = {
  channel: { id: 'testing-room' }, joined: true, listenOnly: true, muted: false, deafened: false,
  connection: 'alone', participants: [], inputs: [{ id: 'm1', label: 'External mic' }],
  outputs: [{ id: 's1', label: 'Headphones' }], inputDeviceId: '', outputDeviceId: '',
  canChooseOutput: true, sharing: false, sharedScreens: {},
};
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.clearAllMocks(); });

describe('Voice media', () => {
  it('wires each available setting to the media session', () => {
    render(<VoiceDevices seat={seat} run={work => void work()} pending={false} />);
    fireEvent.change(screen.getByLabelText('Microphone'), { target: { value: 'm1' } });
    fireEvent.change(screen.getByLabelText('Speaker'), { target: { value: 's1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Refresh devices' }));
    fireEvent.click(screen.getByRole('button', { name: 'Enable microphone' }));
    expect(calls.setInputDevice).toHaveBeenCalledWith('m1');
    expect(calls.setOutputDevice).toHaveBeenCalledWith('s1');
    expect(calls.refreshDevices).toHaveBeenCalledOnce();
    expect(calls.enableMic).toHaveBeenCalledOnce();
  });

  it('reports the system speaker instead of showing an inert picker', () => {
    render(<VoiceDevices seat={{ ...seat, canChooseOutput: false }} run={() => {}} pending />);
    expect(screen.queryByLabelText('Speaker')).toBeNull();
    expect(screen.getByText('This browser uses its system speaker setting.')).toBeTruthy();
    expect((screen.getByLabelText('Microphone') as HTMLSelectElement).disabled).toBe(true);
  });

  it('does not silently display System default when a selected device goes missing', () => {
    render(<VoiceDevices seat={{ ...seat, inputDeviceId: 'unplugged', inputs: [] }} run={work => void work()} pending={false} />);
    const mic = screen.getByLabelText('Microphone') as HTMLSelectElement;
    expect(mic.value).toBe('unplugged');
    expect(mic.selectedOptions[0]?.textContent).toBe('Previously selected device is unavailable');
    fireEvent.change(mic, { target: { value: '' } });
    expect(calls.setInputDevice).toHaveBeenCalledWith('');
  });

  it('uses the remote stream on a muted inline player and detaches it when removed', () => {
    const track = Object.assign(new EventTarget(), { readyState: 'live', muted: false });
    vi.stubGlobal('MediaStream', class {
      constructor(readonly tracks: MediaStreamTrack[]) {}
      getTracks() { return this.tracks; }
    });
    const stream = { getVideoTracks: () => [track], getAudioTracks: () => ['not included'] } as unknown as MediaStream;
    const view = render(<VoiceScreens seat={{ ...seat, participants: [{ userId: 'peer-id', displayName: 'Alex' }], sharedScreens: { 'peer-id': stream } }} />);
    const video = screen.getByLabelText('Screen shared by Alex') as HTMLVideoElement;
    expect((video.srcObject as MediaStream).getTracks()).toEqual([track]);
    expect(video.muted).toBe(true);
    act(() => { track.muted = true; track.dispatchEvent(new Event('mute')); });
    expect(video.hidden).toBe(true);
    view.rerender(<VoiceScreens seat={seat} />);
    expect(video.srcObject).toBeNull();
  });
});
