import type {Conversation} from '../api/types';
import {preview} from '../util/format';

export function conversationTitle(row: Conversation): string {
  return row.name || row.peer?.displayName || row.peer?.username ||
    (row.isGroup ? 'Group conversation' : 'Conversation');
}

export function conversationPreview(row: Conversation): string {
  if (row.lastMessageEncrypted) return 'Encrypted message';
  const last = row.lastMessage;
  if (!last) return 'No messages yet';
  return preview(last.content) || (last.attachments.length ? 'Attachment' : 'Message');
}

/** Send the session header only to known identity-media paths on this instance. */
export function conversationAvatar(row: Conversation, base: string, token: string | null) {
  const path = row.avatarUrl || row.peer?.avatarUrl;
  if (!token || !path ||
      !/^\/api\/attachments\/(profile\/pf-[a-f0-9-]+|conversation\/cv-[a-f0-9-]+)$/i.test(path)) return null;
  return {uri: base.replace(/\/+$/, '') + path, headers: {Authorization: 'Bearer ' + token}};
}
