import type { DmMessage } from '../../platform/api';

// The channel routes and gateway frames speak snake_case, while DMs and the
// thread endpoint use camelCase. Keep absent fields absent on live edits so
// a partial update cannot overwrite the identity or reply count in history.
export function messageRow(raw: unknown): DmMessage {
  const row = raw as DmMessage & {
    author_id?: string; author_name?: string; author_display?: string;
    author_avatar?: string | null; author_is_bot?: boolean | number;
    created_at?: string; edited_at?: string | null; thread_root_id?: string | null;
    reply_count?: number;
  };
  return {
    ...row,
    ...(row.author_id !== undefined ? { authorId: row.authorId ?? row.author_id } : {}),
    ...(row.author_name !== undefined || row.author_display !== undefined
      ? { authorName: row.authorName || row.author_display || row.author_name } : {}),
    ...(row.author_avatar !== undefined ? { authorAvatar: row.authorAvatar ?? row.author_avatar } : {}),
    ...(row.author_is_bot !== undefined ? { authorIsBot: row.authorIsBot ?? !!row.author_is_bot } : {}),
    ...(row.created_at !== undefined ? { createdAt: row.createdAt ?? row.created_at } : {}),
    ...(row.edited_at !== undefined ? { editedAt: row.editedAt ?? row.edited_at } : {}),
    ...(row.thread_root_id !== undefined ? { threadRootId: row.threadRootId ?? row.thread_root_id } : {}),
    ...(row.reply_count !== undefined ? { replyCount: Number(row.replyCount ?? row.reply_count) } : {}),
  };
}

// A sender may receive the gateway copy before the HTTP response. Upsert once
// and increment the parent badge only for a genuinely new reply.
export function receiveMessage(previous: DmMessage[] | null, incoming: DmMessage): DmMessage[] {
  const rows = previous || [];
  if (rows.some((entry) => entry.id === incoming.id)) return rows.map((row) => (
    row.id === incoming.id ? { ...row, ...incoming, embeds: incoming.embeds?.length ? incoming.embeds : row.embeds } : row
  ));
  const updated = incoming.threadRootId
    ? rows.map((row) => row.id === incoming.threadRootId
      ? { ...row, replyCount: (row.replyCount || 0) + 1 } : row)
    : rows;
  return [...updated, incoming];
}

// History and HTTP answers are for the requesting account. A gateway summary
// can have been computed for somebody else; derive ownership from its sample.
export function liveReactions(
  next: NonNullable<DmMessage['reactions']>,
  meId: string | undefined,
  previous: DmMessage['reactions'],
) {
  return next.map((reaction) => {
    const users = reaction.users || [];
    const inSample = !!meId && users.includes(String(meId));
    const sampleIsPartial = (reaction.count ?? 0) > users.length;
    return {
      ...reaction,
      me: inSample || (sampleIsPartial && previous?.some((old) =>
        old.emoji === reaction.emoji && (old.me ?? old.mine) === true) === true),
    };
  });
}
