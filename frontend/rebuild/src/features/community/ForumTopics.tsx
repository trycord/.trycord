import { useEffect, useState, type FormEvent } from 'react';
import { request, type DmMessage } from '../../platform/api';
import { Button, Card, Notice } from '../../ui/primitives';
import { DateLabel, LoadState, readable, useRead } from '../../screens/PageDirectory';
import { messageRow } from '../messages/rows';

type Sort = 'latest' | 'oldest' | 'replies';
type Topic = DmMessage & { author_display?: string; author_name?: string; subscribed?: boolean; last_activity_at?: string };
const limit = 20;
const base = (channel: string) => '/api/channels/' + encodeURIComponent(channel) + '/topics';

export function topicLabel(row: Topic): string {
  const raw = row.content || '';
  if (row.encrypted) return 'Encrypted topic';
  // The list exposes a stored row rather than the thread endpoint's shaped
  // envelope. Do not preview stored ciphertext; the thread adapter opens it
  // only when the reader chooses to see the discussion.
  if (!raw.startsWith('\u0000') && raw.trimStart().startsWith('{')) {
    try {
      const body = JSON.parse(raw) as { e2ee?: unknown; envelopes?: unknown };
      if (body && body.e2ee === 1 && Array.isArray(body.envelopes)) return 'Encrypted topic';
    } catch { /* ordinary text */ }
  }
  const compact = raw.replace(/^\u0000/, '').trim().replace(/\s+/g, ' ');
  return compact.length > 150 ? compact.slice(0, 147) + '…' : compact || 'Topic with an attachment';
}

export function ForumTopics({ channel, revision, open }: {
  channel: string; revision: string; open: (row: DmMessage) => void;
}) {
  const [sort, setSort] = useState<Sort>('latest');
  const [draft, setDraft] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState<string | null>(null);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [subscriptions, setSubscriptions] = useState<Record<string, boolean>>({});
  const result = useRead((signal) => request<{ topics: Topic[]; total: number }>('GET', base(channel) + '?' +
    new URLSearchParams({ sort, q: search, offset: String((page - 1) * limit), limit: String(limit) }), { signal }),
  [channel, sort, search, page, revision]);
  useEffect(() => { setSubscriptions({}); setStatus(null); }, [channel]);
  async function follow(row: Topic, following: boolean) {
    if (busy) return;
    setBusy(row.id); setStatus(null);
    try {
      const reply = await request<{ subscribed: boolean }>(following ? 'DELETE' : 'POST',
        base(channel) + '/' + encodeURIComponent(row.id) + '/subscribe');
      setSubscriptions(previous => ({ ...previous, [row.id]: reply.subscribed }));
      setStatus({ ok: true, text: reply.subscribed ? 'Following this topic.' : 'Unfollowed this topic.' });
    } catch (error) { setStatus({ ok: false, text: readable(error) }); }
    finally { setBusy(null); }
  }
  function submit(event: FormEvent) {
    event.preventDefault(); setSearch(draft.trim()); setPage(1);
  }
  return <section className="tp-stack" aria-label="Forum topics">
    <Card title="Topics">
      <form className="tp-form-row" onSubmit={submit}>
        <label className="tp-field">Search topics<input type="search" className="ui-input" value={draft} maxLength={100}
          onChange={event => setDraft(event.currentTarget.value)} /></label>
        <label className="tp-field">Sort topics<select className="ui-input" value={sort} onChange={event => {
          setSort(event.currentTarget.value as Sort); setPage(1);
        }}>
          <option value="latest">Latest activity</option><option value="oldest">Oldest</option><option value="replies">Most replies</option>
        </select></label>
        <Button type="submit">Search</Button>
      </form>
    </Card>
    {status ? <Notice tone={status.ok ? 'good' : 'bad'}>{status.text}</Notice> : null}
    <Card title={search ? 'Matching topics' : 'Discussions'}>
      <LoadState waiting={result.waiting} error={result.error} retry={result.retry}
        empty={result.data?.topics.length === 0 ? (search ? 'No topics match your search.' : 'No topics yet.') : undefined} />
      {result.data?.topics.length ? <ul className="tp-result-list">
        {result.data.topics.map(raw => {
          const row = { ...raw, ...messageRow(raw) };
          const following = subscriptions[row.id] ?? !!row.subscribed;
          const name = topicLabel(row);
          return <li className="tp-result" key={row.id}>
            <div className="tp-result-body">
              <strong>{name}</strong><p className="tp-meta">
                {row.authorName || 'Member'} · {row.replyCount || 0} {row.replyCount === 1 ? 'reply' : 'replies'}
                {row.last_activity_at ? <> · <DateLabel value={row.last_activity_at} /></> : null}
              </p>
            </div>
            <div className="tp-actions">
              <Button tone="quiet" onClick={() => open(row)} aria-label={'Open topic: ' + name}>Open topic</Button>
              <Button tone="quiet" disabled={busy !== null} onClick={() => void follow(row, following)}
                aria-pressed={following}>{following ? 'Unfollow' : 'Follow'}</Button>
            </div>
          </li>;
        })}
      </ul> : null}
      {page > 1 || (result.data?.total ?? 0) > limit ? <div className="tp-pager">
        <Button tone="quiet" disabled={page <= 1 || result.waiting} onClick={() => setPage(current => current - 1)}>Previous</Button>
        <span>Page {page}</span>
        <Button tone="quiet" disabled={page * limit >= (result.data?.total ?? 0) || result.waiting} onClick={() => setPage(current => current + 1)}>Next</Button>
      </div> : null}
    </Card>
  </section>;
}
