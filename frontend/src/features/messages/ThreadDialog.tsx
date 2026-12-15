import { useEffect, useRef, useState } from 'react';
import { ApiError, type DmMessage, type MessageThread } from '../../platform/api';
import { encrypted, mediaUrl } from '../../platform/legacy';
import { EmberNotice, type EmberNoticeData } from '../../ui/EmberNotice';
import { trackChatWrite } from './WriteNotice';
import { Button } from '../../ui/primitives';
import { Icon } from '../../ui/Icon';
import { Dialog } from '../../ui/overlays';
import { useDirectionalSwipe } from '../../ui/useDirectionalSwipe';
import type { MessageReportScope } from '../reports/ReportDialog';
import { MessageTimeline } from './Timeline';
import { messageRow } from './rows';
import { MessageComposer, previewPreference } from './Composer';
import { useConversationDraft } from './useConversationDraft';
import { useComposerWriteLock } from './useComposerWriteLock';

export function ThreadDialog({
  scopeId, messageId, meId, history, channelBackfill, liveVersion, load, post, onPosted, onClose, docked, parentLabel, focusRequest, reportScope, jumpTarget, fullscreen,
}: {
  scopeId: string;
  messageId: string;
  meId?: string;
  liveVersion: string;
  docked?: boolean;
  fullscreen?: boolean;
  parentLabel?: string;
  focusRequest?: number;
  jumpTarget?: string | null;
  reportScope?: MessageReportScope;
  history?: DmMessage[] | null;
  channelBackfill?: boolean;
  load: (messageId: string) => Promise<MessageThread>;
  post?: (body: unknown) => Promise<DmMessage>;
  onPosted: (reply: DmMessage) => void;
  onClose: () => void;
}) {
  const flowRef = useRef<HTMLDivElement>(null);
  const direction = typeof document !== 'undefined' && document.documentElement.dir === 'rtl' ? 'left' : 'right';
  const backSwipe = useDirectionalSwipe(direction, fullscreen ? onClose : undefined, true);
  const jumped = useRef<string | null>(null);
  const [thread, setThread] = useState<MessageThread | null>(null);
  const { draft, update: setDraft, nonceForSend, clearIfSent, isCurrentDraftOwner } =
    useConversationDraft('thread', JSON.stringify([scopeId, messageId]));
  const [skipPreview, setSkipPreview] = useState(false);
  const { sending, beginWrite, finishWrite } = useComposerWriteLock();
  const [reload, retryLoad] = useState(0);
  const [error, setError] = useState('');
  const [writeIssue, setWriteIssue] = useState<EmberNoticeData | null>(null);

  useEffect(() => {
    let current = true;
    setError('');
    void load(messageId).then(async (data) => {
      const [root, ...replies] = (await encrypted.readRows([data.root, ...data.replies], scopeId)).map(messageRow);
      if (current && root) setThread({ root, replies });
    }).catch((failure: unknown) => {
      if (!current) return;
      const transient = failure instanceof ApiError && (failure.status === 0 || failure.status >= 500);
      if (!transient) setThread(null);
      setError(transient ? 'Check your connection, then try again.' : 'The thread could not be opened.');
    });
    return () => { current = false; };
  }, [scopeId, messageId, liveVersion, load, reload]);

  useEffect(() => {
    if (!thread || !jumpTarget || jumped.current === jumpTarget) return;
    const target = Array.from(flowRef.current?.querySelectorAll<HTMLElement>('[data-chat-message]') || [])
      .find(node => node.dataset.chatMessage === jumpTarget);
    if (!target) return;
    const frame = requestAnimationFrame(() => {
      if (!target.isConnected) return;
      jumped.current = jumpTarget;
      target.scrollIntoView({ block: 'center' });
      target.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [thread, jumpTarget]);

  async function reply() {
    const content = draft.trim();
    if (!thread || !post || !content) return;
    const nonce = nonceForSend(content);
    if (!nonce || !beginWrite()) return;
    setWriteIssue(null);
    const write = trackChatWrite('reply');
    const clearSent = () => {
      clearIfSent(content, nonce);
      setSkipPreview(false);
    };
    try {
      const sent = await encrypted.send(scopeId, { content, replyToId: thread.root.id },
        (body) => {
          if (!isCurrentDraftOwner()) throw new Error('The active account changed.');
          return write.post(() => post({ ...(previewPreference(body, skipPreview) as object), clientNonce: nonce }));
        });
      if (sent) {
        const row = messageRow(await encrypted.readRow(sent, scopeId));
        setThread((prev) => prev && !prev.replies.some((item) => item.id === row.id)
          ? { ...prev, replies: [...prev.replies, row] } : prev);
        clearSent();
        onPosted(row);
      } else if (write.confirmed) {
        clearSent();
        setWriteIssue(write.notice(null));
      }
    } catch (failure) {
      setWriteIssue(write.notice(failure));
      if (write.confirmed) clearSent();
    } finally {
      finishWrite();
    }
  }

  // Current servers do not carry embeds in the thread read. Reuse only the
  // same-scope history already loaded by this conversation; don't fetch URLs.
  const recent = new Map((history || []).map((row) => [row.id, row]));
  const threadRows = thread ? [thread.root, ...thread.replies].map((row) =>
    ({ ...row, embeds: recent.get(row.id)?.embeds || row.embeds,
      authorName: recent.get(row.id)?.authorName || row.authorName,
      authorAvatar: recent.get(row.id)?.authorAvatar || row.authorAvatar })) : [];

  const count = thread?.replies.length ?? 0;
  const summary = thread ? count + (count === 1 ? ' reply' : ' replies') : 'Reading thread';
  const actions = { resolveMedia: mediaUrl, reportScope };
  const flow = (
    <div className={'tb-thread-flow' + (fullscreen ? ' tb-thread-flow--mobile' : '')} ref={flowRef}
      {...(fullscreen ? backSwipe.handlers : {})}
      onPointerDown={fullscreen ? event => {
        if (!event.isPrimary) { backSwipe.handlers.onPointerDown(event); return; }
        // Start only in the leading content gutter, not at the OS edge,
        // over text or controls, or in the reply composer.
        const bounds = event.currentTarget.getBoundingClientRect();
        const distance = direction === 'left' ? bounds.right - event.clientX : event.clientX - bounds.left;
        const padding = Number.parseFloat(getComputedStyle(event.currentTarget).paddingInlineStart) || 0;
        if (distance >= Math.max(12, padding) && distance < Math.max(12, padding) + 10) backSwipe.handlers.onPointerDown(event);
      } : undefined}>
      {error ? <EmberNotice title={thread ? 'Thread could not refresh' : 'Thread unavailable'} tone="warning">
        {error} <Button tone="quiet" onClick={() => retryLoad(n => n + 1)}>Retry thread</Button>
      </EmberNotice> : null}
      {!thread && !error ? <p role="status" className="tb-muted">Reading the thread…</p> : null}
      {threadRows[0] ? <>
        <section className="tb-thread-root" aria-label="Original message">
          <h3 className="tb-thread-kicker">Original message</h3>
          <MessageTimeline mobileDm={fullscreen} messages={[threadRows[0]]} meId={meId} actions={actions} hideDaySeparators />
        </section>
        <section className="tb-thread-replies" aria-label="Replies">
          <h3 className="tb-thread-kicker">{summary}</h3>
          {count > 0 ? <MessageTimeline mobileDm={fullscreen} messages={threadRows.slice(1)} meId={meId} actions={actions} hideDaySeparators />
            : <p className="tb-muted">No replies yet.</p>}
        </section>
      </> : null}
    </div>
  );
  const composer = thread ? (post
    ? <MessageComposer label="Reply in thread" value={draft} busy={sending} onChange={setDraft}
        notice={writeIssue} onDismissNotice={() => setWriteIssue(null)}
        onSend={() => void reply()} skipPreview={skipPreview} onSkipPreview={setSkipPreview}
        channelBackfill={channelBackfill} focusRequest={focusRequest}
        mentionServerId={reportScope?.targetType === 'message' ? reportScope.serverId : undefined} mentionViewerId={meId} />
    : <p className="tb-thread-note tb-muted">You cannot reply in this channel.</p>) : null;

  if (docked && !fullscreen) return (
    <aside className="tb-thread-dock" aria-label="Thread"
      onKeyDown={(event) => { if (event.key === 'Escape') { event.stopPropagation(); onClose(); } }}>
      <header className="tb-thread-header">
        <div><h2 className="tb-thread-title">Thread</h2>{parentLabel ? <p>{parentLabel}</p> : null}</div>
        <Button tone="quiet" className="tb-thread-close" aria-label="Close thread" title="Close thread" onClick={onClose}>
          <Icon name="x" size={16} />
        </Button>
      </header>
      {flow}
      {composer}
    </aside>
  );

  return (
    <Dialog open title="Thread" description={parentLabel} wide onClose={onClose} fullscreen={fullscreen}
      backLabel={fullscreen ? 'Back to conversation' : undefined}>
      <div className={'tb-thread-modal' + (fullscreen ? ' tb-thread-screen' : '')}>
        {!fullscreen ?
          <Button tone="quiet" className="tb-thread-back" onClick={onClose}>
            <Icon name="chevron-left" size={14} /> Back to conversation
          </Button> : null}
        {flow}
        {composer}
      </div>
    </Dialog>
  );
}

export function threadVersion(messages: DmMessage[] | null, messageId: string) {
  return (messages || []).filter((row) => row.id === messageId || row.threadRootId === messageId)
    .map((row) => (row.id + ':' + (row.editedAt || '') + ':' + (row.replyCount || 0))).join('|');
}
