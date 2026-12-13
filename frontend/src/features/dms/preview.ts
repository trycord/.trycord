import type { DmSummary } from '../../platform/api';

export function conversationName(dm: DmSummary): string {
  return dm.isGroup ? dm.name || 'A group' : dm.peer?.displayName || dm.peer?.username || 'Direct message';
}
