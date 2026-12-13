// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';

import { Api } from '../../src/platform/api';
import { MessageTimeline } from '../../src/features/messages/Timeline';

const originals = { ...Api };

afterEach(() => {
  cleanup();
  Object.assign(Api, originals);
});

const row = (over: Record<string, unknown>) => ({
  id: 'm1',
  authorId: 'u1',
  authorName: 'Ada',
  content: 'Hello there',
  createdAt: '2026-12-10T12:00:00.000Z',
  reactions: [],
  attachments: [],
  ...over,
});

describe('the message timeline', () => {
  it('groups a run by one author, separates days and draws reactions', () => {
    const view = render(
      <MessageTimeline
        meId="u1"
        messages={[
          row({ id: 'a', createdAt: '2026-12-10T12:00:00.000Z' }),
          row({ id: 'b', createdAt: '2026-12-10T12:01:00.000Z', content: 'Second line' }),
          row({ id: 'c', authorId: 'u2', authorName: 'Lin', createdAt: '2026-12-11T09:00:00.000Z', reactions: [{ emoji: '🔥', count: 2, me: true }] }),
        ] as never[]}
      />,
    );

    // The first two share a head; the third starts one.
    expect(view.getAllByText('Ada').length).toBe(1);
    expect(view.getByText('Lin')).toBeTruthy();
    // Two days, two separators.
    expect(view.container.querySelectorAll('.tb-daysep').length).toBe(2);
    const reaction = view.getByRole('button', { name: /🔥 2/ });
    expect(reaction.className).toContain('is-mine');
    // Two containers (Ada's run, Lin's message), three lines in total: a run
    // by one author is merged rather than stacked as separate blocks.
    expect(view.container.querySelectorAll('.tb-msg').length).toBe(2);
    expect(view.container.querySelectorAll('.tb-msg-line').length).toBe(3);
  });

  it('offers only the actions it was handed', () => {
    const pinned: string[] = [];
    const view = render(
      <MessageTimeline
        meId="u1"
        messages={[row({ id: 'a' })] as never[]}
        actions={{ onPin: (message, pin) => pinned.push(message.id + ':' + pin) }}
      />,
    );

    fireEvent.click(view.getByRole('button', { name: 'More actions for this message' }));
    fireEvent.click(view.getByRole('menuitem', { name: 'Pin message' }));
    expect(pinned).toEqual(['a:true']);

    // No delete was handed over, so it is not offered.
    fireEvent.click(view.getByRole('button', { name: 'More actions for this message' }));
    expect(view.queryByRole('menuitem', { name: 'Delete message' })).toBeNull();
  });

  it('offers edit on your own message only when the caller can edit', () => {
    const edited: string[] = [];
    const view = render(
      <MessageTimeline
        meId="u1"
        messages={[row({ id: 'mine' }), row({ id: 'theirs', authorId: 'u2', authorName: 'Lin', createdAt: '2026-12-10T12:30:00.000Z' })] as never[]}
        actions={{ onEdit: (entry) => edited.push(entry.id) }}
      />,
    );

    const moreButtons = view.getAllByRole('button', { name: 'More actions for this message' });
    fireEvent.click(moreButtons[0] as HTMLElement);
    fireEvent.click(view.getByRole('menuitem', { name: 'Edit message' }));
    expect(edited).toEqual(['mine']);

    // The other author's message offers no edit even though the callback exists.
    fireEvent.click(moreButtons[1] as HTMLElement);
    expect(view.queryByRole('menuitem', { name: 'Edit message' })).toBeNull();
  });
});

describe('restored message actions', () => {
  it('opens the thread for the root or a reply and speaks server reaction ownership', () => {
    const opened: string[] = [];
    const reactions: boolean[] = [];
    const view = render(<MessageTimeline messages={[
      row({ id: 'a', replyCount: 1, reactions: [{ emoji: '🔥', count: 1, mine: true }] }),
      row({ id: 'b', threadRootId: 'a' }),
    ]} actions={{
      onThread: (entry) => opened.push(entry.threadRootId || entry.id),
      onReact: (_entry, _emoji, alreadyReacted) => reactions.push(alreadyReacted),
    }} />);
    fireEvent.click(view.getByRole('button', { name: '1 reply' }));
    fireEvent.click(view.getByRole('button', { name: 'Part of a thread' }));
    fireEvent.click(view.getByRole('button', { name: '🔥 1' }));
    expect(opened).toEqual(['a', 'a']);
    expect(reactions).toEqual([true]);
  });

  it('offers moderator removal without offering edit on another reader’s message', () => {
    const removed: string[] = [];
    const view = render(<MessageTimeline messages={[row({ id: 'their-message', authorId: 'other' })]} meId="viewer" actions={{
      onEdit: () => { throw new Error('not the author'); },
      onDelete: (entry) => removed.push(entry.id),
      canDeleteOthers: true,
    }} />);
    fireEvent.click(view.getByRole('button', { name: 'More actions for this message' }));
    expect(view.queryByRole('menuitem', { name: 'Edit message' })).toBeNull();
    fireEvent.click(view.getByRole('menuitem', { name: 'Delete message' }));
    expect(removed).toEqual(['their-message']);
  });
});
