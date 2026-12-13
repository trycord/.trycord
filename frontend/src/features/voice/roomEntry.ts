import { useEffect, useReducer, useSyncExternalStore } from 'react';
import { voiceSession } from '../../platform/legacy';

type Room = { id: string; name: string; serverId: string; type: 'voice' | 'stage' };
type Entry = { pending: string | null; error: { id: string; message: string } | null };
let entry: Entry = { pending: null, error: null };
const listeners = new Set<() => void>();
const read = () => entry;

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

function update(next: Entry) {
  entry = next;
  for (const listener of listeners) listener();
}

export function voiceRoomType(type: unknown): Room['type'] | null {
  return type === 'voice' || type === 'stage' ? type : null;
}

export function isVoiceRoomDoubleClick(event: {
  button: number; altKey: boolean; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean;
}) {
  return event.button === 0 && !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey;
}

export async function joinVoiceRoom(room: Room, userId?: string): Promise<void> {
  if (entry.pending || voiceSession.current().joined) return;
  update({ pending: room.id, error: null });
  try {
    if (userId) voiceSession.setLocalUserId(userId);
    await voiceSession.join(room);
    const seat = voiceSession.current();
    if (!seat.joined) {
      update({ pending: null, error: { id: room.id, message: seat.note || 'The room could not be joined. Try again.' } });
    }
  } catch (error) {
    update({ pending: null, error: { id: room.id, message: error instanceof Error ? error.message : 'The room could not be joined. Try again.' } });
  } finally {
    if (entry.pending === room.id) update({ pending: null, error: null });
  }
}

export function useVoiceSeat() {
  const [, bump] = useReducer((version: number) => version + 1, 0);
  useEffect(() => voiceSession.subscribe(bump), []);
  return voiceSession.current();
}

export function useVoiceEntry() {
  return useSyncExternalStore(subscribe, read, read);
}
