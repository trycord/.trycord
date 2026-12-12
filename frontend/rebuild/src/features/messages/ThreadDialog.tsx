import { useEffect, useState, type FormEvent } from 'react';
import type { DmMessage, MessageThread } from '../../platform/api';
import { encrypted, mediaUrl } from '../../platform/legacy';
import { Button, Notice } from '../../ui/primitives';
import { Dialog } from '../../ui/overlays';
import { MessageTimeline } from './Timeline';
import { messageRow } from './rows';

export function ThreadDialog({
  scopeId, messageId, meId, liveVersion, load, post, onPosted, onClose,
}: {
  scopeId: string;
  messageId: string;
  meId?: string;
  liveVersion: string;
  load: (messageId: string) => Promise<MessageThread>;
  post?: (body: unknown) => Promise<DmMessage>;
  onPosted: (reply: DmMessage) => void;
  onClose: () => void;
}) {
  const [thread, setThread] = useState<MessageThread | null>(null);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let current = true;
    setError('');
    void load(messageId).then(async (data) => {
      const [root, ...replies] = (await encrypted.readRows([data.root, ...data.replies], scopeId)).map(messageRow);
      if (current && root) setThread({ root, replies });
    }).catch((failure: unknown) => {
      if (current) { setThread(null); setError(failure instanceof Error ? failure.message : 'The thread could not be opened.'); }
    });
    return () => { current = false; };
  }, [scopeId, messageId, liveVersion, load]);

  async function reply(event: FormEvent) {
    event.preventDefault();
    if (!thread || !post || !draft.trim() || sending) return;
    setSending(true);
    setError('');
    try {
      const sent = await encrypted.send(scopeId, { content: draft.trim(), replyToId: thread.root.id }, post);
      if (sent) {
        const row = messageRow(await encrypted.readRow(sent, scopeId));
        setThread((prev) => prev && !prev.replies.some((item) => item.id === row.id)
          ? { ...prev, replies: [...prev.replies, row] } : prev);
        setDraft('');
        onPosted(row);
      }
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'The reply could not be sent.');
    } finally {
      setSending(false);
    }
  }

  return (
    <Dialog open title="Thread" wide onClose={onClose}>
      {error ? <Notice tone="bad">{error}</Notice> : null}
      {!thread && !error ? <p role="status" className="tb-muted">Reading the thread…</p> : null}
      {thread ? <>
        <MessageTimeline messages={[thread.root, ...thread.replies]} meId={meId} actions={{ resolveMedia: mediaUrl }} />
        {!thread.replies.length ? <p className="tb-muted">No replies yet.</p> : null}
        {post ? <form className="tb-composer" onSubmit={(event) => void reply(event)}>
          <textarea className="tb-composer-input" rows={2} aria-label="Reply in thread"
            placeholder="Reply in thread" value={draft} onChange={(event) => setDraft(event.target.value)} />
          <Button type="submit" disabled={!draft.trim() || sending}>{sending ? 'Sending…' : 'Reply'}</Button>
        </form> : <p className="tb-muted">You cannot reply in this channel.</p>}
      </> : null}
    </Dialog>
  );
}

export function threadVersion(messages: DmMessage[] | null, messageId: string) {
  return (messages || []).filter((row) => row.id === messageId || row.threadRootId === messageId)
    .map((row) => (row.id + ':' + (row.editedAt || '') + ':' + (row.replyCount || 0))).join('|');
}
