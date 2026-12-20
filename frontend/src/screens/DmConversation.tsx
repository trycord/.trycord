import '../features/dms/iphone-installed-messages.css';
import { backendUrl } from '../platform/config';
import { useDirectionalSwipe } from '../ui/useDirectionalSwipe';
import DmVideoCall from '../features/voice/DmVideoCall';
import { ChatAvatar } from '../features/dms/ChatAvatar';
import { backToDmInbox } from '../features/dms/mobileInbox';
import '../features/dms/mobile-inbox.css';
import '../features/dms/mobile-bubbles.css';
import '../features/dms/mobile-thread.css';
// Encrypted messages are opened on-device and sent using the shared E2EE adapter.

import { useCallback, useEffect, useId, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';

import {
  Api, type DmDetail, type DmMessage,
} from '../platform/api';
import { dmEvents, encrypted, mediaUrl, realtime } from '../platform/legacy';
import { session } from '../platform/session';
import { useStore } from '../platform/useStore';
import { notifyInboxChanged } from '../features/dms/changeSignal';
import { navigate } from '../platform/router';
import { GroupSettings } from '../features/dms/GroupSettings';
import { GroupInvitations } from '../features/dms/GroupDialogs';
import { useConversationDraft } from '../features/messages/useConversationDraft';
import { useComposerWriteLock } from '../features/messages/useComposerWriteLock';
import { conversationPositionKey, ConversationHistory, HISTORY_PAGE, mergeInitialHistory } from '../features/messages/ConversationHistory';
import { useHistoryReconnect } from '../features/messages/useHistoryReconnect';
import { ConversationSearch, revealSearchResult } from '../features/messages/ConversationSearch';
import { EmberNotice, type EmberNoticeData } from '../ui/EmberNotice';
import { useAttachmentShare } from '../features/messages/AttachmentShare';
import { trackChatWrite } from '../features/messages/WriteNotice';
import { useReadPosition } from '../features/messages/ReadPosition';
import { HistoryPlaceholder } from '../features/messages/HistoryPlaceholder';
import { MessageTimeline } from '../features/messages/Timeline';
import { EncryptionControl } from '../features/messages/EncryptionControl';
import { MessageComposer, previewPreference } from '../features/messages/Composer';
import { liveReactions, messageRow, receiveMessage } from '../features/messages/rows';
import { ThreadDialog, threadVersion } from '../features/messages/ThreadDialog';
import { useThreadDock } from '../features/messages/useThreadDock';
import { DmHistoryLoading } from '../app/RouteLoading';
import { StageToolbar } from '../app/StageToolbar';
import { Icon } from '../ui/Icon';
import { Button, ContextAction, Notice } from '../ui/primitives';
import { Dialog } from '../ui/overlays';

const MOBILE_DM = '(max-width: 900px)';
function subscribeDmViewport(callback: () => void) {
  const size = window.matchMedia?.(MOBILE_DM);
  size?.addEventListener?.('change', callback);
  return () => size?.removeEventListener?.('change', callback);
}
const isMobileDm = () => globalThis.matchMedia?.(MOBILE_DM).matches ?? false;
const serverDmViewport = () => false;

type ThreadReturn = { active: HTMLElement | null; source: string; top: number; anchor?: { id: string; delta: number } };

function GroupActionOverflow({ compact, children }: { compact: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const holder = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useId();
  useEffect(() => {
    if (!open || !compact) return;
    function outside(event: globalThis.PointerEvent) {
      if (!(event.target instanceof Element) || holder.current?.contains(event.target)
        || event.target.closest('.ui-dialog-veil')) return;
      setOpen(false);
    }
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [open, compact]);

  return <div ref={holder} className="tb-dm-group-overflow" onKeyDown={event => {
    if (compact && open && event.key === 'Escape' && event.target instanceof Node && holder.current?.contains(event.target)) {
      event.stopPropagation();
      setOpen(false);
      trigger.current?.focus({ preventScroll: true });
    }
  }}>
    {compact ? <button ref={trigger} type="button" className="tb-dm-chat-back tb-dm-overflow-trigger"
      aria-label="More group actions" aria-expanded={open} aria-controls={panel} onClick={() => setOpen(value => !value)}>
      <Icon name="more" size={21} />
    </button> : null}
    <div id={panel} className="tb-dm-group-options" hidden={compact && !open}>{children}</div>
  </div>;
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Try again.';
}

function personName(person?: { displayName?: string; username?: string } | null): string {
  return (person && (person.displayName || person.username)) || 'Someone';
}

function titleOf(dm: DmDetail | null): string {
  if (!dm) return 'Direct message';
  if (dm.isGroup) return dm.name || 'A group';
  return dm.peer ? personName(dm.peer) : 'Direct message';
}

// The opened rows already carry the message contract; this narrows what the
// timeline needs without inventing fields the server did not send.
function PinnedList({ conversationId }: { conversationId: string }) {
  const [rows, setRows] = useState<DmMessage[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function load(): Promise<void> {
    setError(null);
    try {
      const pins = await Api.dmPins(conversationId);
      setRows((await encrypted.readRows(pins, conversationId)).map(messageRow));
    } catch (e) {
      setError(message(e));
    }
  }

  useEffect(() => { void load(); }, [conversationId]);

  if (error) return <Notice tone="bad">{error}</Notice>;
  if (rows === null) return <p className="tb-muted" role="status">Reading the pins…</p>;
  if (!rows.length) return <p className="tb-muted">Nothing pinned yet. Pin a message from its menu.</p>;
  return (
    <ul className="tb-list">
      {rows.map((pin) => (
        <li key={pin.id} className="tb-list-row">
          <span className="tb-list-main">
            <span className="tb-list-title">{pin.authorName || 'Someone'}</span>
            <span className="tb-list-sub">{pin.content || 'An attachment'}</span>
          </span>
          <Button tone="quiet" onClick={() => {
            Api.unpinDm(conversationId, pin.id).then(load).catch((e: unknown) => setError(message(e)));
          }}>Unpin</Button>
        </li>
      ))}
    </ul>
  );
}

export function DmConversation({ conversationId }: { conversationId: string }) {
  const sessionState = useStore(session);
  const [dm, setDm] = useState<DmDetail | null>(null);
  const [messages, setMessages] = useState<DmMessage[] | null>(null);
  const [initialMayHaveMore, setInitialMayHaveMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const historySync = useHistoryReconnect(
    conversationId, sessionState.user?.id, true, messages, setMessages,
    (after, limit) => Api.dmMessages(conversationId, { after, limit }),
  );
  const { draft, update: updateDraft, nonceForSend, clearIfSent, isCurrentDraftOwner } = useConversationDraft('dm', conversationId);
  const [skipPreview, setSkipPreview] = useState(false);
  const { sending, beginWrite, finishWrite } = useComposerWriteLock();
  const attachment = useAttachmentShare();
  const [writeIssue, setWriteIssue] = useState<EmberNoticeData | null>(null);
  const [pinsOpen, setPinsOpen] = useState(false);
  const [groupOpen, setGroupOpen] = useState(false);
  const closeGroup = useCallback(() => setGroupOpen(false), []);
  const [searchOpen, setSearchOpen] = useState(false);
  const closeSearch = useCallback(() => setSearchOpen(false), []);
  const [deleting, setDeleting] = useState<DmMessage | null>(null);
  const [deletePending, setDeletePending] = useState(false);
  const [thread, setThread] = useState<string | null>(null);
  const [replyFocus, setReplyFocus] = useState(0);
  const { host: conversation, fits: canDockThread } = useThreadDock();
  const mobile = useSyncExternalStore(subscribeDmViewport, isMobileDm, serverDmViewport);
  const threadDocked = !!thread && canDockThread && !mobile;
  const returnToChat = useRef<ThreadReturn | null>(null);
  const restoreFrame = useRef(0);
  useEffect(() => () => cancelAnimationFrame(restoreFrame.current), []);
  const closeThread = useCallback(() => {
    setThread(null);
    setReplyFocus(0);
    const saved = returnToChat.current;
    returnToChat.current = null;
    if (!saved) return;
    cancelAnimationFrame(restoreFrame.current);
    restoreFrame.current = requestAnimationFrame(() => {
      const host = conversation.current;
      const scroll = host?.querySelector<HTMLElement>('.tb-convo-scroll');
      if (!scroll) return;
      const nodes = Array.from(scroll.querySelectorAll<HTMLElement>('[data-chat-message]'));
      const anchor = saved.anchor && nodes.find(node => node.dataset.chatMessage === saved.anchor?.id);
      scroll.scrollTop = anchor && saved.anchor
        ? scroll.scrollTop + anchor.getBoundingClientRect().top - scroll.getBoundingClientRect().top - saved.anchor.delta
        : saved.top;
      const source = saved.active?.isConnected && host?.contains(saved.active)
        ? saved.active : nodes.find(node => node.dataset.chatMessage === saved.source) || scroll;
      // Do not reopen the software keyboard when returning from the thread.
      (source.matches('textarea,input,[contenteditable]') ? scroll : source).focus({ preventScroll: true });
    });
  }, [conversation]);
  function openThread(entry: DmMessage, reply?: boolean) {
    if (mobile && !thread) {
      const scroll = conversation.current?.querySelector<HTMLElement>('.tb-convo-scroll');
      if (scroll) {
        const bounds = scroll.getBoundingClientRect();
        const visible = Array.from(scroll.querySelectorAll<HTMLElement>('[data-chat-message]'))
          .find(node => node.getBoundingClientRect().bottom > bounds.top);
        const id = visible?.dataset.chatMessage;
        returnToChat.current = {
          active: document.activeElement instanceof HTMLElement ? document.activeElement : null,
          source: entry.id, top: scroll.scrollTop,
          anchor: visible && id ? { id, delta: visible.getBoundingClientRect().top - bounds.top } : undefined,
        };
      }
    }
    cancelAnimationFrame(restoreFrame.current);
    setThread(entry.threadRootId || entry.id);
    setReplyFocus((value) => reply && !mobile ? value + 1 : 0);
  }
  const [typingWho, setTypingWho] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ id: string; content: string } | null>(null);
  const lastTyping = useRef(0);
  const typingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  async function load(): Promise<void> {
    setHistoryLoading(true);
    setHistoryError(null);
    try {
      const detail = await Api.dm(conversationId);
      setDm(detail);
      const page = detail.messages || [];
      setInitialMayHaveMore(page.length >= HISTORY_PAGE);
      const initial = (await encrypted.readRows(page, conversationId)).map(messageRow);
      setMessages(current => mergeInitialHistory(initial, current));
    } catch (e) {
      setHistoryError(message(e));
    } finally {
      setHistoryLoading(false);
    }
  }

  useEffect(() => { void load(); }, [conversationId]);

  // Live updates from the shared gateway: the same socket and event names as
  // the current client. An arriving row is opened on this device before it is
  // drawn, exactly like a loaded one.
  useEffect(() => {
    realtime.joinDm(conversationId);
    const keep = (event: unknown) => String((event as { conversationId?: string }).conversationId || '') === String(conversationId);
    const offs = [
      realtime.on(dmEvents.message, (event) => {
        if (!keep(event)) return;
        encrypted.readRow(event, conversationId)
          .then((row) => setMessages((previous) => {
            const next = messageRow(row);
            return receiveMessage(previous, next);
          }))
          .catch(() => { /* the row is picked up on the next open */ });
      }),
      realtime.on(dmEvents.conversation, (event) => {
        if (keep(event)) void Api.dm(conversationId).then(setDm).catch(() => {});
      }),
      realtime.on(dmEvents.updated, (event) => {
        if (!keep(event)) return;
        encrypted.readRow(event, conversationId)
          .then((row) => {
            const next = messageRow(row);
            setMessages((previous) => (previous || []).map((entry) => (
              entry.id === next.id ? { ...entry, ...next } : entry
            )));
          })
          .catch(() => {});
      }),
      realtime.on(dmEvents.deleted, (event) => {
        if (!keep(event)) return;
        const id = (event as { id?: string }).id;
        if (id) historySync.noteDelete(id);
        setMessages((previous) => (previous || []).filter((entry) => entry.id !== id));
      }),
      realtime.on(dmEvents.embeds, (event) => {
        if (!keep(event)) return;
        const frame = event as { messageId?: string; embeds?: DmMessage['embeds'] };
        if (!frame.messageId || !Array.isArray(frame.embeds)) return;
        setMessages((previous) => previous?.map((row) =>
          row.id === frame.messageId ? { ...row, embeds: frame.embeds } : row) ?? null);
      }),
      realtime.on(dmEvents.reaction, (event) => {
        if (!keep(event)) return;
        const frame = event as { id?: string; reactions?: DmMessage['reactions'] };
        setMessages((previous) => (previous || []).map((entry) => (
          entry.id === frame.id ? { ...entry, reactions: liveReactions(frame.reactions || [], sessionState.user?.id, entry.reactions) } : entry
        )));
      }),
      ...([dmEvents.pinned, dmEvents.unpinned].map((eventName, index) =>
        realtime.on(eventName, (event) => {
          if (!keep(event)) return;
          const id = (event as { messageId?: string }).messageId;
          setMessages((previous) => (previous || []).map((entry) =>
            entry.id === id ? { ...entry, pinned: index === 0 } : entry));
        }))),
      realtime.on(dmEvents.typing, (event) => {
        if (!keep(event)) return;
        const who = (event as { username?: string }).username || 'Someone';
        setTypingWho(who);
        if (typingTimer.current) clearTimeout(typingTimer.current);
        typingTimer.current = setTimeout(() => setTypingWho(null), 4200);
      }),
    ];
    return () => {
      for (const off of offs) off();
      realtime.leaveDm();
      if (typingTimer.current) clearTimeout(typingTimer.current);
    };
  }, [conversationId, sessionState.user?.id]);


  async function deliver(payload: unknown, clientNonce: string): Promise<boolean> {
    if (!beginWrite()) return false;
    setWriteIssue(null);
    const write = trackChatWrite('message');
    try {
      const sent = await encrypted.send(
        conversationId,
        payload,
        (body) => {
          if (!isCurrentDraftOwner()) throw new Error('The active Trycord session changed.');
          const prepared = previewPreference(body, skipPreview) as object;
          return write.post(() => Api.sendDm(conversationId, { ...prepared, clientNonce }));
        },
      );
      if (!sent) {
        if (write.confirmed) setWriteIssue(write.notice(null));
        return write.confirmed;
      }
      const opened = await encrypted.readRow(sent, conversationId);
      setMessages((previous) => receiveMessage(previous, messageRow(opened)));
      return true;
    } catch (e) {
      setWriteIssue(write.notice(e));
      return write.confirmed;
    } finally {
      finishWrite();
    }
  }

  function beginEdit(entry: DmMessage) {
    if (!entry.pending && !entry.unreadable && entry.content) setEditing({ id: entry.id, content: entry.content });
  }
  function editLatest() {
    const me = sessionState.user?.id;
    const entry = me && messages?.slice().reverse().find(row => row.authorId === me && !row.pending && !row.unreadable && !!row.content);
    if (entry) beginEdit(entry);
  }

  async function send(): Promise<void> {
    const content = (editing?.content ?? draft).trim();
    if (!content || sending) return;
    if (editing) {
      if (!beginWrite()) return;
      setWriteIssue(null);
      const write = trackChatWrite('edit');
      try {
        const sent = await encrypted.send(conversationId, { content },
          (body) => write.post(() => Api.updateDm(conversationId, editing.id, body)));
        if (!sent) {
          if (write.confirmed) { setWriteIssue(write.notice(null)); setEditing(null); }
          return;
        }
        const updated = messageRow(await encrypted.readRow(sent, conversationId));
        setMessages((previous) => (previous || []).map((row) => (
          row.id === editing.id ? { ...row, ...updated } : row
        )));
        setEditing(null);
      } catch (e) {
        setWriteIssue(write.notice(e));
        if (write.confirmed) setEditing(null);
      } finally {
        finishWrite();
      }
      return;
    }
    const nonce = nonceForSend(content);
    if (nonce && await deliver({ content }, nonce)) {
      clearIfSent(content, nonce);
      setSkipPreview(false);
    }
  }

  async function sendFile(file: File | undefined): Promise<void> {
    if (!file || !beginWrite()) return;
    setWriteIssue(null);
    const attempt = attachment.start();
    const write = trackChatWrite('attachment');
    try {
      const uploaded = await encrypted.upload(
        conversationId,
        file,
        (plain) => Api.uploadDmAttachment(conversationId, plain),
      );
      if (attempt.cancelled) return;
      const id = typeof uploaded === 'object' && uploaded ? (uploaded as { id?: string }).id : uploaded;
      if (!id) throw new Error('The file was uploaded but the server gave no id for it.');
      const sent = await encrypted.send(
        conversationId,
        { content: '', attachmentIds: [id] },
        (body) => {
          if (!isCurrentDraftOwner()) throw new Error('The active Trycord session changed.');
          return attempt.post(() => write.post(() => Api.sendDm(conversationId, body)));
        },
      );
      if (!sent) {
        if (write.confirmed) setWriteIssue(write.notice(null));
        return;
      }
      const opened = await encrypted.readRow(sent, conversationId);
      setMessages((previous) => receiveMessage(previous, messageRow(opened)));
    } catch (e) {
      if (!attempt.cancelled) setWriteIssue(write.notice(e));
    } finally {
      if (attempt.cancelled) setWriteIssue({
        title: 'Attachment not shared', detail: 'No attachment message was sent. Select the file again if you want to share it.',
        tone: 'info',
      });
      attempt.finish();
      finishWrite();
    }
  }

  const fetchOlder = async (before: string) => (await encrypted.readRows(
    await Api.dmMessages(conversationId, { before, limit: HISTORY_PAGE }), conversationId)).map(messageRow);
  function openSearchHit(row: DmMessage) {
    setSearchOpen(false);
    if (!revealSearchResult(conversation.current, row.id)) openThread(row);
  }
  const loadThread = useCallback((id: string) => Api.dmThread(conversationId, id), [conversationId]);
  const postReply = useCallback((body: unknown) => Api.sendDm(conversationId, body), [conversationId]);

  async function deleteMessage() {
    if (!deleting || deletePending) return;
    setDeletePending(true);
    try {
      await Api.deleteDm(conversationId, deleting.id);
      historySync.noteDelete(deleting.id);
      setMessages(previous => (previous || []).filter(row => row.id !== deleting.id));
    } catch (failure) { setError(message(failure)); }
    finally { setDeletePending(false); setDeleting(null); }
  }
  const meId = sessionState.user?.id;
  const title = titleOf(dm);
  const peer = dm?.peer as (NonNullable<DmDetail['peer']> & { avatarUrl?: string | null; avatar_url?: string | null }) | undefined;
  const people = (dm?.people || []).map((person) => personName(person)).join(', ');
  const members = dm?.memberCount || dm?.people?.length || dm?.members?.length;
  const mobileSub = dm?.isGroup ? (members ? members + (members === 1 ? ' member' : ' members') : 'Group conversation')
    : peer?.username ? '@' + peer.username : '';

  const last = messages?.length ? messages[messages.length - 1] : undefined;
  const onFollowingChange = useReadPosition(last?.id ?? null, !searchOpen && !pinsOpen && !thread,
    async () => { await Api.dmRead(conversationId); notifyInboxChanged(); });

  const inboxSwipe = useDirectionalSwipe('right', thread ? undefined : backToDmInbox, true);

  return (
    <section aria-label="Conversation" ref={conversation} className={'tb-conversation has-message-stream tb-dm-chat' + (threadDocked ? ' has-thread-panel' : '')}>
      <StageToolbar><header className="tb-convo-head" data-dm-group={dm?.isGroup ? true : undefined} {...inboxSwipe.handlers}>
        <div className="tb-convo-key">
          <button type="button" className="tb-dm-chat-back" aria-label="Back to messages" onClick={backToDmInbox}>
            <Icon name="chevron-left" size={23} />
          </button>
          <span className="tb-convo-mark"><Icon name={dm?.isGroup ? 'users' : 'message'} size={18} /></span>
          <ChatAvatar title={title} group={dm?.isGroup} peer={dm?.isGroup ? undefined : peer?.id}
            avatar={dm?.isGroup ? dm.avatarUrl : peer?.avatarUrl || peer?.avatar_url} />
          <div className="tb-convo-identity">
            <h1 className="tb-convo-title">{title}</h1>
            <p className="tb-convo-sub tb-dm-chat-desktop-sub">{people || (dm?.isGroup ? 'A group conversation' : 'A conversation between two people')}</p>
            {mobileSub ? <p className="tb-convo-sub tb-dm-chat-mobile-sub">{mobileSub}</p> : null}
          </div>
        </div>
        <div className="tb-convo-actions">
          {dm?.isGroup && mobile ? <>
            <ContextAction icon="search" label="Find" onClick={() => { closeThread(); setSearchOpen(true); }} disabled={!messages} />
            <GroupActionOverflow compact>
              {dm.permissions?.canAddMembers ? <GroupInvitations conversationId={conversationId} members={dm.people || dm.members || []}
                onMembersChanged={() => { notifyInboxChanged(); void Api.dm(conversationId).then(setDm).catch(e => setError(message(e))); }} /> : null}
              <ContextAction icon="settings" label="Group settings" onClick={() => { closeThread(); setGroupOpen(true); }} />
              <EncryptionControl id={conversationId} />
              <ContextAction icon="pin" label="Pinned" onClick={() => setPinsOpen(true)} />
            </GroupActionOverflow>
          </> : <>
            {dm?.isGroup && dm.permissions?.canAddMembers ? <GroupInvitations conversationId={conversationId} members={dm.people || dm.members || []}
              onMembersChanged={() => { notifyInboxChanged(); void Api.dm(conversationId).then(setDm).catch(e => setError(message(e))); }} /> : null}
            {dm?.isGroup ? <ContextAction icon="settings" label="Group settings"
              onClick={() => { closeThread(); setGroupOpen(true); }} /> : null}
            {dm ? <EncryptionControl id={conversationId} /> : null}
            <ContextAction icon="search" label="Find" onClick={() => { closeThread(); setSearchOpen(true); }} disabled={!messages} />
            <ContextAction icon="pin" label="Pinned" onClick={() => setPinsOpen(true)} />
          </>}
        </div>
      </header></StageToolbar>
      {dm?.peer&&!dm.isGroup?<DmVideoCall key={conversationId} conversationId={conversationId}/>:null}
      <span className="tb-dm-chat-edge" aria-hidden="true" {...inboxSwipe.handlers} />

      <ConversationHistory readingKey={conversationPositionKey(backendUrl(), meId, 'dm', conversationId)} rows={messages} setRows={setMessages} initialMayHaveMore={initialMayHaveMore} onFollowingChange={onFollowingChange}
        fetchOlder={fetchOlder}>
        {historySync.needsRetry && <EmberNotice title="Some newer messages haven’t synced" tone="warning">
          <Button tone="quiet" onClick={historySync.retry}>Retry message sync</Button>
        </EmberNotice>}
        {historyError && messages?.length ? <EmberNotice title="Full history couldn’t load" tone="warning">{historyError} <Button tone="quiet" onClick={() => void load()}>Retry history</Button></EmberNotice> : null}
        {error ? <EmberNotice title="Conversation notice" tone="warning" onDismiss={() => setError(null)}>{error}</EmberNotice> : null}
        {typingWho ? <p className="tb-typing" aria-live="polite">{typingWho} is typing…</p> : null}
        {!messages?.length && (historyLoading || historyError) ? (
          historyError ? <HistoryPlaceholder label="Reading the conversation…" error={historyError} onRetry={() => void load()} />
            : <DmHistoryLoading />
        ) : !messages?.length ? (
          <p className="tb-muted">No messages yet. Say the first thing.</p>
        ) : (
          <MessageTimeline
            mobileDm
            messages={messages}
            meId={meId}
            actions={{
              resolveMedia: mediaUrl,
              onThread: openThread,
              reportScope: { targetType: 'dm' },
              canReplyInThread: true,
              onPin: (entry, pinned) => {
                const work = pinned ? Api.pinDm(conversationId, entry.id) : Api.unpinDm(conversationId, entry.id);
                work.then(() => {
                  setMessages((previous) => (previous || []).map((row) => (
                    row.id === entry.id ? { ...row, pinned } : row
                  )));
                }).catch((e: unknown) => setError(message(e)));
              },
              onEdit: beginEdit,
              onDelete: setDeleting,
              onReact: (entry, emoji, active) => {
                const work = active
                  ? Api.unreactDm(conversationId, entry.id, emoji)
                  : Api.reactDm(conversationId, entry.id, emoji);
                work.then((answer) => {
                  const reactions = answer && answer.reactions;
                  if (!Array.isArray(reactions)) return;
                  setMessages((previous) => (previous || []).map((row) => (
                    row.id === entry.id ? { ...row, reactions } : row
                  )));
                }).catch((e: unknown) => setError(message(e)));
              },
            }}
          />
        )}
      </ConversationHistory>

      <MessageComposer label={'Message ' + title} value={editing?.content ?? draft} busy={sending} editing={!!editing} onEditLatest={editLatest}
        skipPreview={skipPreview} onSkipPreview={setSkipPreview}
        notice={writeIssue} onDismissNotice={() => setWriteIssue(null)}
        before={attachment.control} onSend={() => void send()} onFile={(file) => void sendFile(file)}
        onCancel={() => { setEditing(null); setWriteIssue(null); }}
        onChange={(value) => {
          if (editing) { setEditing({ ...editing, content: value }); return; }
          updateDraft(value);
          const at = Date.now();
          if (at - lastTyping.current > 3000 && value) {
            lastTyping.current = at;
            realtime.typing(conversationId);
          }
        }} />

      {thread ? <ThreadDialog reportScope={{ targetType: 'dm' }} key={thread} scopeId={conversationId} messageId={thread} meId={meId}
        history={messages} liveVersion={threadVersion(messages, thread)} load={loadThread} post={postReply}
        onPosted={(row) => setMessages((previous) => receiveMessage(previous, row))} onClose={closeThread} docked={threadDocked} fullscreen={mobile} parentLabel={title} focusRequest={replyFocus} /> : null}

      <Dialog open={!!deleting} title="Delete message" description="This removes the message for everyone in this conversation."
        onClose={() => { if (!deletePending) setDeleting(null); }} actions={<>
          <Button tone="quiet" onClick={() => setDeleting(null)} disabled={deletePending}>Cancel</Button>
          <Button onClick={() => void deleteMessage()} disabled={deletePending}>{deletePending ? 'Deleting…' : 'Delete'}</Button>
        </>} />
      {groupOpen && dm?.isGroup ? <GroupSettings dm={dm} viewerId={sessionState.user?.id}
        onChanged={setDm} onClose={closeGroup} onLeft={() => navigate('/dms')} /> : null}
      {searchOpen && messages ? <ConversationSearch rows={messages} canLoadEarlier={initialMayHaveMore}
        fetchOlder={fetchOlder} isInHistory={(id) => messages.some((row) => row.id === id)}
        onClose={closeSearch} onOpen={openSearchHit} /> : null}
      <Dialog open={pinsOpen} title="Pinned messages" wide onClose={() => setPinsOpen(false)}>
        {pinsOpen ? <PinnedList conversationId={conversationId} /> : null}
      </Dialog>
    </section>
  );
}
