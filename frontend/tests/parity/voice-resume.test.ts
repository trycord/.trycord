// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import type { VoiceSurface } from '../../src/platform/legacy';
// @ts-expect-error -- exercise the shared JavaScript module used by desktop and mobile without importing its unrelated bridges.
import * as actualVoice from '../../packages/voiceSession.js';
const Voice = actualVoice as VoiceSurface;

const api = vi.hoisted(() => ({
  voiceCapabilities: vi.fn(),
  voiceMeshJoin: vi.fn(),
  voiceMeshPeers: vi.fn(),
  voiceMeshLeave: vi.fn(),
  voiceMeshSignal: vi.fn(),
}));
const realtime = vi.hoisted(() => new Map<string, (status: string) => void>());
vi.mock('../../packages/api.js', () => ({ default: api }));
vi.mock('../../packages/realtime.js', () => ({ on: (event: string, handler: (status: string) => void) => {
  realtime.set(event, handler); return () => realtime.delete(event);
} }));

const channel = { id: 'room', serverId: 'server', name: 'Voice', type: 'voice' };

afterEach(async () => {
  await Voice.leave();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

it('keeps capture while hidden, reconciles the authorized seat immediately on resume and does not auto-join a removed seat', async () => {
  let hidden = false;
  vi.spyOn(document, 'hidden', 'get').mockImplementation(() => hidden);
  const track = { kind: 'audio', readyState: 'live', enabled: true, stop: vi.fn() };
  const getUserMedia = vi.fn().mockResolvedValue({ getAudioTracks: () => [track], getTracks: () => [track] });
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } });
  vi.stubGlobal('RTCPeerConnection', class {});
  Voice.setLocalUserId('me');
  api.voiceCapabilities.mockResolvedValue({ features: { voiceVideo: { enabled: true, provider: 'mesh' } } });
  api.voiceMeshJoin.mockResolvedValue({ provider: 'mesh', participants: [], iceServers: [] });
  api.voiceMeshPeers.mockResolvedValue({ participants: ['me'] });
  api.voiceMeshLeave.mockResolvedValue({});

  await Voice.join(channel);
  expect(Voice.current().joined).toBe(true);
  expect(getUserMedia).toHaveBeenCalledTimes(1);
  Voice.setMuted(true);
  Voice.setDeafened(true);
  api.voiceMeshPeers.mockClear();
  hidden = true;
  document.dispatchEvent(new Event('visibilitychange'));
  expect(Voice.current().joined).toBe(true);
  expect(track.stop).not.toHaveBeenCalled();
  expect(api.voiceMeshPeers).not.toHaveBeenCalled();
  track.readyState = 'ended';
  hidden = false;
  document.dispatchEvent(new Event('visibilitychange'));
  window.dispatchEvent(new Event('pageshow'));
  await vi.waitFor(() => expect(Voice.current().listenOnly).toBe(true));
  expect(api.voiceMeshPeers).toHaveBeenCalledTimes(1);
  expect(Voice.current().muted).toBe(true);
  expect(Voice.current().deafened).toBe(true);
  expect(getUserMedia).toHaveBeenCalledTimes(1);

  api.voiceMeshPeers.mockResolvedValue({ participants: [] });
  realtime.get('status')?.('online');
  await vi.waitFor(() => expect(Voice.current().joined).toBe(false));
  expect(api.voiceMeshJoin).toHaveBeenCalledTimes(1);
  expect(api.voiceMeshLeave).not.toHaveBeenCalled();
  expect(getUserMedia).toHaveBeenCalledTimes(1);
  api.voiceMeshPeers.mockClear();
  window.dispatchEvent(new Event('online'));
  expect(api.voiceMeshPeers).not.toHaveBeenCalled();
});
