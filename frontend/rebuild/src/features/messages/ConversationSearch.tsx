import { useState } from 'react';
import { type DmMessage } from '../../platform/api';
import { Dialog } from '../../ui/overlays';
import { Button, Notice } from '../../ui/primitives';
import { beforeCursor, HISTORY_PAGE, prependHistory } from './ConversationHistory';

export function findMessages(rows: DmMessage[], query: string): DmMessage[] {
  const match = query.trim().toLocaleLowerCase();
  if (match.length < 2) return [];
  return rows.filter(row => !row.unreadable && !row.pending && typeof row.content === 'string'
    && row.content.toLocaleLowerCase().includes(match)).reverse();
}

export function revealSearchResult(host: HTMLElement | null, id: string): boolean {
  const target = Array.from(host?.querySelectorAll<HTMLElement>('.tb-convo-scroll [data-chat-message]') || [])
    .find(node => node.dataset.chatMessage === id);
  if (!target) return false;
  requestAnimationFrame(() => {
    if (!target.isConnected) return;
    target.scrollIntoView({ block: 'center' });
    target.focus({ preventScroll: true });
  });
  return true;
}

// The query never leaves this device. Earlier pages reuse the conversation's
// authenticated history and existing decrypt adapter, not an unscoped index.
export function ConversationSearch({ rows, canLoadEarlier, fetchOlder, onClose, onOpen, isInHistory }: {
  rows: DmMessage[];
  canLoadEarlier: boolean;
  fetchOlder: (before: string) => Promise<DmMessage[]>;
  onClose: () => void;
  onOpen: (row: DmMessage) => void;
  isInHistory: (id: string) => boolean;
}) {
  const [history, setHistory] = useState(rows);
  const [draft, setDraft] = useState('');
  const [query, setQuery] = useState('');
  const [more, setMore] = useState(canLoadEarlier);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const hits = findMessages(history, query);

  async function loadEarlier() {
    const start = history[0];
    if (!start || !more || pending) return;
    setPending(true);
    setError('');
    try {
      const earlier = await fetchOlder(beforeCursor(start));
      const next = prependHistory(earlier, history);
      setHistory(next);
      setMore(earlier.length >= HISTORY_PAGE && next.length > history.length);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Earlier messages could not be loaded.');
    } finally { setPending(false); }
  }

  return <Dialog open title="Find in this conversation" wide onClose={onClose}>
    <form className="tb-conversation-search" onSubmit={(event) => {
      event.preventDefault();
      if (draft.trim().length >= 2) setQuery(draft.trim());
    }}>
      <label htmlFor="conversation-search-text">Message text</label>
      <input id="conversation-search-text" className="tb-composer-input" type="search" autoComplete="off"
        value={draft} maxLength={200} onChange={(event) => setDraft(event.currentTarget.value)} />
      <Button type="submit" disabled={draft.trim().length < 2}>Find</Button>
    </form>
    <p className="tb-muted">Search stays on this device. {more ? 'Load earlier messages to extend it.' : 'Unreadable messages cannot be searched.'}</p>
    {query ? <>
      <p className="tb-muted" role="status">{hits.length} {hits.length === 1 ? 'match' : 'matches'} in {history.length} loaded messages.</p>
      {hits.length ? <ul className="tb-list">
        {hits.map(row => <li className="tb-list-row tb-search-match" key={row.id}>
          <div className="tb-list-main">
            <span className="tb-list-title">{row.authorName || 'Someone'}</span>
            <span className="tb-list-sub">{row.content}</span>
          </div>
          <Button tone="quiet" onClick={() => onOpen(row)}>
            {isInHistory(row.id) ? 'Show in chat' : 'Open message context'}
          </Button>
        </li>)}
      </ul> : null}
      {more ? <Button tone="quiet" disabled={pending} onClick={() => void loadEarlier()}>
        {pending ? 'Loading earlier messages…' : 'Search earlier messages'}
      </Button> : null}
      {error ? <Notice tone="bad">{error}</Notice> : null}
    </> : null}
  </Dialog>;
}
