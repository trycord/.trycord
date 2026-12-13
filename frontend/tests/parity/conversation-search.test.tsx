// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { ConversationSearch, findMessages } from '../../src/features/messages/ConversationSearch';
import { MessageText } from '../../src/features/messages/MessageText';

afterEach(cleanup);

describe('Conversation search and formatting', () => {
  it('only searches readable rows and keeps newest results first', () => {
    expect(findMessages([
      { id: 'one', content: 'EMBER notes' },
      { id: 'two', content: 'secret ember', unreadable: true },
      { id: 'three', content: 'Ember settings' },
      { id: 'four', content: 'ember', pending: true },
    ], ' emBer ').map(row => row.id)).toEqual(['three', 'one']);
  });

  it('loads older scoped history by cursor before opening real context', async () => {
    const fetchOlder = vi.fn(async () => [{ id: 'old', content: 'Archived Ember notes' }]);
    const onOpen = vi.fn();
    render(<ConversationSearch rows={[{ id: 'new', seq: 52, content: 'Current notes' }]}
      canLoadEarlier fetchOlder={fetchOlder} onClose={() => {}} onOpen={onOpen} isInHistory={() => false} />);
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'Ember' } });
    fireEvent.click(screen.getByRole('button', { name: 'Find' }));
    fireEvent.click(screen.getByRole('button', { name: 'Search earlier messages' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Open message context' }));
    expect(fetchOlder).toHaveBeenCalledWith('52');
    expect(onOpen).toHaveBeenCalledWith({ id: 'old', content: 'Archived Ember notes' });
  });

  it('formats text with safe inline elements and never renders raw HTML', () => {
    const { container } = render(<MessageText text={'**Bold** *Emphasis* ~~old~~ `https://example.test/x` <img src=x> https://example.test/'} />);
    expect(container.querySelector('strong')?.textContent).toBe('Bold');
    expect(container.querySelector('em')?.textContent).toBe('Emphasis');
    expect(container.querySelector('del')?.textContent).toBe('old');
    expect(container.querySelector('code')?.textContent).toBe('https://example.test/x');
    expect(container.querySelectorAll('a')).toHaveLength(1);
    expect(container.querySelector('img')).toBeNull();
    expect(container.textContent).toContain('<img src=x>');
  });
});
