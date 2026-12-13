// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { Api } from '../../src/platform/api';
import { MessageComposer } from '../../src/features/messages/Composer';
import { insertMention, mentionAt } from '../../src/features/messages/mentionCompletion';

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

it('keeps content on both sides of the caret and does not complete emails or code', () => {
  const value = 'Hello @aliCe, see you.';
  expect(insertMention(value, mentionAt(value, 9)!, 'alice.dev').value).toBe('Hello @alice.dev, see you.');
  expect(mentionAt('me@ali', 6)).toBeNull();
  expect(mentionAt('`@ali', 5)).toBeNull();
});

it('completes a community username with Enter without sending the draft to the server', async () => {
  const send = vi.fn();
  const members = vi.spyOn(Api, 'serverMembers').mockResolvedValue({
    items: [{ id: 'member', username: 'ana.dev', displayName: 'Ana' }], total: 1, hasMore: false,
  });
  function Sample() {
    const [value, setValue] = useState('');
    return <MessageComposer label="Chat" value={value} onChange={setValue} onSend={send} mentionServerId="room" />;
  }
  render(<Sample />);
  const input = screen.getByRole('textbox', { name: 'Chat' });
  fireEvent.change(input, { target: { value: 'Hi @an', selectionStart: 6, selectionEnd: 6 } });
  await screen.findByRole('option');
  fireEvent.keyDown(input, { key: 'Enter' });
  expect((input as HTMLTextAreaElement).value).toBe('Hi @ana.dev ');
  expect(send).not.toHaveBeenCalled();
  expect(members).toHaveBeenCalledOnce();
  expect(members).toHaveBeenCalledWith('room', { limit: 150, signal: expect.any(AbortSignal) });
});
