// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { VoiceSeat } from '../../src/platform/legacy';

const calls = vi.hoisted(() => ({ current: vi.fn(), subscribe: vi.fn(), join: vi.fn(),
  setLocalUserId: vi.fn(), voiceParticipants: vi.fn() }));
vi.mock('../../src/platform/api', () => ({ Api: calls }));
vi.mock('../../src/platform/legacy', () => ({
  voiceSession: calls, voiceStates: {}, createIcon: () => document.createElementNS('http://www.w3.org/2000/svg', 'svg'),
}));
import { isVoiceRoomDoubleClick, joinVoiceRoom, voiceRoomType } from '../../src/features/voice/roomEntry';
import { VoiceRoom, VoiceRoomJoin } from '../../src/screens/VoiceRoom';

const seat: VoiceSeat = {
  channel: null, joined: false, muted: false, deafened: false, connection: 'idle',
  participants: [], inputs: [], outputs: [], inputDeviceId: '', outputDeviceId: '',
  canChooseOutput: false, sharing: false, sharedScreens: {},
};
const room = { id: 'testing-room', name: 'Studio', serverId: 'community', type: 'stage' } as const;

afterEach(() => { cleanup(); vi.resetAllMocks(); });
function openRoom() {
  calls.current.mockReturnValue(seat);
  calls.subscribe.mockReturnValue(() => {});
  calls.voiceParticipants.mockResolvedValue([]);
  return render(<><VoiceRoomJoin room={room} meId="viewer" />
    <VoiceRoom serverId={room.serverId} channelId={room.id} channelName={room.name} /></>);
}

it('does not passively join and renders a compact, explicitly named entry control', async () => {
  openRoom();
  await screen.findByText(/Nobody is in here/);
  expect(calls.join).not.toHaveBeenCalled();
  expect(screen.queryByText('Your voice session')).toBeNull();
  expect(screen.getByRole('button', { name: 'Join Studio' })).toBeTruthy();
});

it('serializes competing gestures; preserves actual stage type and reports a refused join', async () => {
  let complete!: () => void;
  calls.join.mockReturnValueOnce(new Promise<void>(resolve => { complete = resolve; }));
  openRoom();
  await screen.findByText(/Nobody is in here/);
  fireEvent.click(screen.getByRole('button', { name: 'Join Studio' }));
  expect(screen.getByText('Joining…')).toBeTruthy();
  await joinVoiceRoom(room, 'viewer');
  await joinVoiceRoom({ ...room, id: 'other-room' }, 'viewer');
  expect(calls.join).toHaveBeenCalledExactlyOnceWith(room);
  expect(calls.setLocalUserId).toHaveBeenCalledExactlyOnceWith('viewer');
  calls.current.mockReturnValue({ ...seat, note: 'You cannot connect to this channel.' });
  await act(async () => { complete(); });
  expect((await screen.findByRole('alert')).textContent).toContain('You cannot connect to this channel.');
  expect((screen.getByRole('button', { name: 'Join Studio' }) as HTMLButtonElement).disabled).toBe(false);
});

it('never silently leaves, switches, or rejoins an active voice seat', async () => {
  calls.current.mockReturnValue({ ...seat, joined: true, channel: { id: 'other-room' } });
  await joinVoiceRoom(room, 'viewer');
  calls.current.mockReturnValue({ ...seat, joined: true, channel: { id: room.id } });
  await joinVoiceRoom(room, 'viewer');
  expect(calls.join).not.toHaveBeenCalled();
});

it('only treats an unmodified primary double-click and supported row types as join gestures', () => {
  const ordinary = { button: 0, ctrlKey: false, shiftKey: false, metaKey: false, altKey: false };
  expect(isVoiceRoomDoubleClick(ordinary)).toBe(true);
  for (const modifier of ['altKey', 'ctrlKey', 'metaKey', 'shiftKey']) {
    expect(isVoiceRoomDoubleClick({ ...ordinary, [modifier]: true })).toBe(false);
  }
  expect(isVoiceRoomDoubleClick({ ...ordinary, button: 1 })).toBe(false);
  expect(voiceRoomType('voice')).toBe('voice');
  expect(voiceRoomType('stage')).toBe('stage');
  expect(voiceRoomType('text')).toBeNull();
});
