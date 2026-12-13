// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { beforeCursor, ConversationHistory, mergeInitialHistory, prependHistory } from '../../src/features/messages/ConversationHistory';
import { MessageComposer } from '../../src/features/messages/Composer';
import type { DmMessage } from '../../src/platform/api';

afterEach(cleanup);
const row = (id: string, seq?: number, content?: string): DmMessage => ({ id, seq, content });

describe('Ember conversation history', () => {
  it('uses the server sequence if available and keeps the original fallback', () => {
    expect(beforeCursor(row('message-id', 42))).toBe('42');
    expect(beforeCursor(row('message-id'))).toBe('message-id');
  });

  it('dedupes older pages and keeps the higher-fidelity loaded copy', () => {
    expect(prependHistory([row('a'), row('b'), row('a')], [row('b', 2, 'newer edit')]))
      .toEqual([row('a'), row('b', 2, 'newer edit')]);
  });

  it('keeps realtime overlap in its chronological position during the initial read', () => {
    expect(mergeInitialHistory([row('a', 1), row('b', 2), row('c', 3)],
      [row('b', 2, 'realtime edit'), row('d', 4)]).map(message => [message.id, message.content]))
      .toEqual([['a', undefined], ['b', 'realtime edit'], ['c', undefined], ['d', undefined]]);
  });

  it('offers retry on a failed older page and marks the actual end after retry', async () => {
    const fetchOlder = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce([row('old')]);
    function Fixture() {
      const [rows, setRows] = useState<DmMessage[] | null>([row('next', 5)]);
      return <ConversationHistory rows={rows} setRows={setRows} initialMayHaveMore fetchOlder={fetchOlder}>
        {rows?.map(item => <p key={item.id} data-chat-message={item.id}>{item.id}</p>)}
      </ConversationHistory>;
    }
    const view = render(<Fixture />);
    fireEvent.click(view.getByRole('button', { name: 'Load earlier messages' }));
    await waitFor(() => expect(view.getByRole('button', { name: 'Retry earlier messages' })).toBeTruthy());
    fireEvent.click(view.getByRole('button', { name: 'Retry earlier messages' }));
    await waitFor(() => expect(view.getByText('Start of conversation')).toBeTruthy());
    expect(fetchOlder).toHaveBeenNthCalledWith(2, '5');
    expect(view.getByText('old')).toBeTruthy();
  });

  it('uses unmodified Up only for an empty, idle composer', () => {
    const onEditLatest = vi.fn();
    const props = { label: 'Message', onEditLatest, onChange: () => {}, onSend: () => {} };
    const view = render(<MessageComposer {...props} value="" />);
    fireEvent.keyDown(view.getByRole('textbox'), { key: 'ArrowUp', ctrlKey: true });
    fireEvent.keyDown(view.getByRole('textbox'), { key: 'ArrowUp' });
    view.rerender(<MessageComposer {...props} value="Unsent" />);
    fireEvent.keyDown(view.getByRole('textbox'), { key: 'ArrowUp' });
    expect(onEditLatest).toHaveBeenCalledTimes(1);
  });
});
