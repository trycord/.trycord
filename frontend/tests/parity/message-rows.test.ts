import { describe, expect, it } from 'vitest';
import { liveReactions, messageRow, receiveMessage } from '../../src/features/messages/rows';

describe('the channel and DM message adapters', () => {
  it('normalizes the channel API without changing DM or encrypted message fields', () => {
    const created = new Date().toISOString();
    const channel = messageRow({
      id: 'one', author_id: 'a', author_name: 'ada', author_display: 'Ada',
      author_avatar: '/api/attachments/profile/avatar', author_is_bot: 1,
      created_at: created, thread_root_id: 'root', reply_count: 2,
      encrypted: true, unreadable: true, content: 'Not available on this device',
    });
    expect(channel).toMatchObject({
      authorId: 'a', authorName: 'Ada', authorAvatar: '/api/attachments/profile/avatar', authorIsBot: true,
      createdAt: created, threadRootId: 'root', replyCount: 2,
      encrypted: true, unreadable: true, content: 'Not available on this device',
    });
    const direct = { id: 'two', authorId: 'b', authorName: 'B', replyCount: 1 };
    expect(messageRow(direct)).toEqual(direct);
  });

  it('counts an HTTP+socket reply only once, without hardcoding the response order', () => {
    const root = { id: 'root', replyCount: 1 };
    const ws = messageRow({ id: 'reply', thread_root_id: 'root', author_name: 'Ada' });
    const result = receiveMessage(receiveMessage([root], ws), { ...ws, content: 'A reply.' });
    expect(result).toHaveLength(2);
    expect(result[0]?.replyCount).toBe(2);
    expect(result[1]?.content).toBe('A reply.');
  });

  it('does not attribute another account’s broadcast reaction to the reader', () => {
    expect(liveReactions([{ emoji: '🔥', count: 1, mine: true, users: ['sender'] }], 'reader', [])
      .map((entry) => entry.me)).toEqual([false]);
    expect(liveReactions([{ emoji: '🔥', count: 1, mine: true, users: ['reader'] }], 'reader', [])
      .map((entry) => entry.me)).toEqual([true]);
  });
});
