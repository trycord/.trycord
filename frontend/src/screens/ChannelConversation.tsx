import { backendUrl } from '../platform/config';
// The server enforces channel permissions; the UI uses them to show available actions.

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

import {
  Api, type ChannelRow, type DmMessage,
} from '../platform/api';
import { channelById, loadChannels } from '../platform/channels';
import { channelEvents, encrypted, mediaUrl, realtime } from '../platform/legacy';
import { placeById, places } from '../platform/places';
import { session } from '../platform/session';
import { useStore } from '../platform/useStore';
import { useConversationDraft } from '../features/messages/useConversationDraft';
import { useComposerWriteLock } from '../features/messages/useComposerWriteLock';
import { conversationPositionKey, ConversationHistory, HISTORY_PAGE, mergeInitialHistory } from '../features/messages/ConversationHistory';
import { useHistoryReconnect } from '../features/messages/useHistoryReconnect';
import { ConversationSearch, revealSearchResult } from '../features/messages/ConversationSearch';
import { EmberNotice, type EmberNoticeData } from '../ui/EmberNotice';
import { useAttachmentShare } from '../features/messages/AttachmentShare';
import { trackChatWrite } from '../features/messages/WriteNotice';
import { notifyChannelActivity } from '../platform/channelActivity';
import { useReadPosition } from '../features/messages/ReadPosition';
import { ForumTopics } from '../features/community/ForumTopics';
import { HistoryPlaceholder } from '../features/messages/HistoryPlaceholder';
import { MessageTimeline } from '../features/messages/Timeline';
import { MessageComposer, previewPreference } from '../features/messages/Composer';
import { liveReactions, messageRow, receiveMessage } from '../features/messages/rows';
import { ThreadDialog, threadVersion } from '../features/messages/ThreadDialog';
import { useThreadDock } from '../features/messages/useThreadDock';
import { Music } from '../features/music/Music';
import { StageToolbar } from '../app/StageToolbar';
import { Icon } from '../ui/Icon';
import { Button, ContextAction, Notice } from '../ui/primitives';
import { VoiceRoom } from './VoiceRoom';
import { voiceRoomType } from '../features/voice/roomEntry';
import { Dialog } from '../ui/overlays';

function message(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Try again.';
}

function canManage(serverId: string): boolean {
  const server = placeById(serverId);
  if (!server) return false;
  const permissions = server.permissions || [];
  return server.is_owner === true || permissions.includes('*') || permissions.includes('MANAGE_MESSAGES');
}

function PinsList({ serverId, channelId, canUnpin }: { serverId: string; channelId: string; canUnpin: boolean }) {
  const [rows, setRows] = useState<DmMessage[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function load(): Promise<void> {
    setError(null);
    try {
      const pins = await Api.listPins(serverId, channelId);
      setRows((await encrypted.readRows(pins, channelId)).map(messageRow));
    } catch (e) {
      setError(message(e));
    }
  }

  useEffect(() => { void load(); }, [serverId, channelId]);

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
          {canUnpin ? <Button tone="quiet" onClick={() => {
            Api.unpinMessage(serverId, channelId, pin.id)
              .then(load)
              .catch((e: unknown) => setError(message(e)));
          }}>Unpin</Button> : null}
        </li>
      ))}
    </ul>
  );
}

export function ChannelConversation({ serverId, channelId, membersOpen, onToggleMembers, onVoiceLayout }: {
  serverId: string;
  channelId: string;
  membersOpen?: boolean;
  onToggleMembers?: () => void;
  onVoiceLayout?: (voice: boolean) => void;
}) {
  const [activityHost,setActivityHost]=useState<HTMLDivElement|null>(null);
  const sessionState = useStore(session);
  const placeState = useStore(places);
  const [channel, setChannel] = useState<ChannelRow | null>(() => channelById(serverId, channelId));
  const isForum = channel?.type === 'forum';
  const [forumHistory, setForumHistory] = useState(false);
  const showingTopics = isForum && !forumHistory;
  const [permissions, setPermissions] = useState<string[] | null>(null);
  const [permissionError, setPermissionError] = useState('');
  const [deleting, setDeleting] = useState<DmMessage | null>(null);
  const [deletePending, setDeletePending] = useState(false);
  const [messages, setMessages] = useState<DmMessage[] | null>(null);
  const [initialMayHaveMore, setInitialMayHaveMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const historySync = useHistoryReconnect(
    channelId, sessionState.user?.id, voiceRoomType(channel?.type) === null, messages, setMessages,
    (after, limit) => Api.channelMessages(channelId, { after, limit }),
  );
  const { draft, update: updateDraft, nonceForSend, clearIfSent, isCurrentDraftOwner } = useConversationDraft('channel', channelId);
  const [skipPreview, setSkipPreview] = useState(false);
  const { sending, beginWrite, finishWrite } = useComposerWriteLock();
  const attachment = useAttachmentShare();
  const [writeIssue, setWriteIssue] = useState<EmberNoticeData | null>(null);
  const [pinsOpen, setPinsOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const closeSearch = useCallback(() => setSearchOpen(false), []);
  const [jumpMessage] = useState(() => {
    const id = new URLSearchParams(location.search).get('message');
    return id && /^[A-Za-z0-9_-]{1,128}$/.test(id) ? id : null;
  });
  const [thread, setThread] = useState<string | null>(jumpMessage);
  const [jumpTarget, setJumpTarget] = useState<string | null>(jumpMessage);
  const [replyFocus, setReplyFocus] = useState(0);
  const { host: conversation, fits: canDockThread } = useThreadDock();
  const threadDocked = !!thread && canDockThread;
  const closeThread = useCallback(() => { setThread(null); setJumpTarget(null); setReplyFocus(0); }, []);
  function openThread(entry: DmMessage, reply?: boolean) {
    setJumpTarget(null);
    setThread(entry.threadRootId || entry.id);
    setReplyFocus((value) => reply ? value + 1 : 0);
  }
  const [typingWho, setTypingWho] = useState<string | null>(null);
  const [forumRevision, setForumRevision] = useState(0);
  const [editing, setEditing] = useState<{ id: string; content: string } | null>(null);
  const typingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    let live = true;
    loadChannels(serverId)
      .then((tree) => {
        if (!live) return;
        setChannel((tree.channels || []).find((entry) => String(entry.id) === String(channelId)) || null);
      })
      .catch((e: unknown) => { if (live) setError(message(e)); });
    return () => { live = false; };
  }, [serverId, channelId]);

  useEffect(() => {
    let current = true;
    Api.channelPermissions(serverId, channelId).then((answer) => {
      if (current) setPermissions(answer.effective);
    }).catch((failure: unknown) => { if (current) setPermissionError(message(failure)); });
    return () => { current = false; };
  }, [serverId, channelId]);

  async function load(): Promise<void> {
    setHistoryLoading(true);
    setHistoryError(null);
    try {
      const page = await Api.channelMessages(channelId, { limit: HISTORY_PAGE });
      const rows = Array.isArray(page) ? page : [];
      setInitialMayHaveMore(rows.length >= HISTORY_PAGE);
      const initial = (await encrypted.readRows(rows, channelId)).map(messageRow);
      setMessages(current => mergeInitialHistory(initial, current));
    } catch (e) {
      setHistoryError(message(e));
    } finally {
      setHistoryLoading(false);
    }
  }

  useEffect(() => { void load(); }, [channelId]);

  useEffect(() => {
    realtime.joinChannel(channelId);
    let forumRefresh: ReturnType<typeof setTimeout> | null = null;
    const refreshForum = () => {
      if (!isForum) return;
      if (forumRefresh) clearTimeout(forumRefresh);
      forumRefresh = setTimeout(() => setForumRevision(current => current + 1), 500);
    };
    const keep = (event: unknown) => String(
      (event as { channel_id?: string; channelId?: string }).channel_id
        || (event as { channelId?: string }).channelId || '',
    ) === String(channelId);
    const offs = [
      realtime.on(channelEvents.message, (event) => {
        if (!keep(event)) return;
        refreshForum();
        encrypted.readRow(event, channelId)
          .then((row) => setMessages((previous) => {
            const next = messageRow(row);
            return receiveMessage(previous, next);
          }))
          .catch(() => {});
      }),
      realtime.on(channelEvents.updated, (event) => {
        if (!keep(event)) return;
        refreshForum();
        encrypted.readRow(event, channelId)
          .then((row) => {
            const next = messageRow(row);
            setMessages((previous) => (previous || []).map((entry) => (
              entry.id === next.id ? { ...entry, ...next } : entry
            )));
          })
          .catch(() => {});
      }),
      realtime.on(channelEvents.deleted, (event) => {
        if (!keep(event)) return;
        refreshForum();
        const id = (event as { id?: string }).id;
        if (id) historySync.noteDelete(id);
        setMessages((previous) => (previous || []).filter((entry) => entry.id !== id)
          .map((row) => row.threadRootId === id ? { ...row, threadRootId: null } : row));
      }),
      realtime.on(channelEvents.embeds, (event) => {
        if (!keep(event)) return;
        const frame = event as { messageId?: string; embeds?: DmMessage['embeds'] };
        if (!frame.messageId || !Array.isArray(frame.embeds)) return;
        const links = frame.embeds.filter(card => card?.kind !== 'bot-card');
        setMessages((previous) => previous?.map(row => row.id === frame.messageId
          ? { ...row, embeds: [...(row.embeds || []).filter(card => card?.kind === 'bot-card'), ...links] }
          : row) ?? null);
      }),
      realtime.on(channelEvents.reaction, (event) => {
        if (!keep(event)) return;
        const frame = event as { id?: string; reactions?: DmMessage['reactions'] };
        setMessages((previous) => (previous || []).map((entry) => (
          entry.id === frame.id ? { ...entry, reactions: liveReactions(frame.reactions || [], sessionState.user?.id, entry.reactions) } : entry
        )));
      }),
      ...([channelEvents.pinned, channelEvents.unpinned].map((eventName, index) =>
        realtime.on(eventName, (event) => {
          if (!keep(event)) return;
          const id = (event as { id?: string }).id;
          setMessages((previous) => (previous || []).map((entry) =>
            entry.id === id ? { ...entry, pinned: index === 0 } : entry));
        }))),
      realtime.on(channelEvents.typing, (event) => {
        if (!keep(event)) return;
        setTypingWho((event as { username?: string }).username || 'Someone');
        if (typingTimer.current) clearTimeout(typingTimer.current);
        typingTimer.current = setTimeout(() => setTypingWho(null), 4200);
      }),
    ];
    return () => {
      for (const off of offs) off();
      realtime.leaveChannel();
      if (forumRefresh) clearTimeout(forumRefresh);
      if (typingTimer.current) clearTimeout(typingTimer.current);
    };
  }, [channelId, sessionState.user?.id, isForum]);


  async function deliver(payload: unknown, clientNonce: string): Promise<boolean> {
    if (!beginWrite()) return false;
    setWriteIssue(null);
    const write = trackChatWrite('message');
    try {
      const sent = await encrypted.send(channelId, payload, (body) => {
        if (!isCurrentDraftOwner()) throw new Error('The active Trycord session changed.');
        const prepared = previewPreference(body, skipPreview) as object;
        return write.post(() => Api.sendChannelMessage(channelId, { ...prepared, clientNonce }));
      });
      if (!sent) {
        if (write.confirmed) setWriteIssue(write.notice(null));
        return write.confirmed;
      }
      const opened = await encrypted.readRow(sent, channelId);
      setMessages((previous) => receiveMessage(previous, messageRow(opened)));
      if (isForum) setForumRevision(current => current + 1);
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
        const sent = await encrypted.send(channelId, { content },
          (body) => write.post(() => Api.updateChannelMessage(channelId, editing.id, body)));
        if (!sent) {
          if (write.confirmed) { setWriteIssue(write.notice(null)); setEditing(null); }
          return;
        }
        const updated = await encrypted.readRow(sent, channelId);
        setMessages((previous) => (previous || []).map((row) => (
          row.id === editing.id ? { ...row, ...messageRow(updated) } : row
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
        channelId,
        file,
        (plain) => Api.uploadChannelAttachment(channelId, plain),
      );
      if (attempt.cancelled) return;
      const id = typeof uploaded === 'object' && uploaded ? (uploaded as { id?: string }).id : uploaded;
      if (!id) throw new Error('The file was uploaded but the server gave no id for it.');
      const sent = await encrypted.send(
        channelId,
        { content: '', attachmentIds: [id] },
        (body) => {
          if (!isCurrentDraftOwner()) throw new Error('The active Trycord session changed.');
          return attempt.post(() => write.post(() => Api.sendChannelMessage(channelId, body)));
        },
      );
      if (!sent) {
        if (write.confirmed) setWriteIssue(write.notice(null));
        return;
      }
      const opened = await encrypted.readRow(sent, channelId);
      setMessages((previous) => receiveMessage(previous, messageRow(opened)));
      if (isForum) setForumRevision(current => current + 1);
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
    await Api.channelMessages(channelId, { before, limit: HISTORY_PAGE }), channelId)).map(messageRow);
  function openSearchHit(row: DmMessage) {
    setSearchOpen(false);
    if (!revealSearchResult(conversation.current, row.id)) openThread(row);
  }
  const loadThread = useCallback((id: string) => Api.channelThread(channelId, id), [channelId]);
  const postReply = useCallback((body: unknown) => Api.sendChannelMessage(channelId, body), [channelId]);

  const title = channel ? '# ' + channel.name : 'Channel';
  const server = (placeState.servers || []).find((entry) => String(entry.id) === String(serverId));
  const can = (permission: string) => permissions?.includes('*') || permissions?.includes(permission) || false;
  const canPost = can('SEND_MESSAGES');
    const canDeleteOthers = can('MANAGE_MESSAGES');
  const pinAllowed = canManage(serverId) && canDeleteOthers;

  async function deleteMessage() {
    if (!deleting || deletePending) return;
    setDeletePending(true);
    try {
      await Api.deleteChannelMessage(channelId, deleting.id);
      historySync.noteDelete(deleting.id);
      setMessages((previous) => (previous || []).filter((row) => row.id !== deleting.id)
        .map((row) => row.threadRootId === deleting.id ? { ...row, threadRootId: null } : row));
      setDeleting(null);
    } catch (failure) { setError(message(failure)); setDeleting(null); }
    finally { setDeletePending(false); }
  }
  const roomType = voiceRoomType(channel?.type);
  const isVoice = roomType !== null;
  useLayoutEffect(() => { onVoiceLayout?.(isVoice); }, [isVoice, onVoiceLayout]);

  const last = messages?.at(-1);
  const onFollowingChange = useReadPosition(last?.id ?? null,
    !!last?.createdAt && !isVoice && !showingTopics && !searchOpen && !pinsOpen && !thread,
    async () => {
      await Api.markChannelRead(channelId, last?.createdAt || '');
      notifyChannelActivity(serverId);
    });

  const toolbar = <StageToolbar><header className="tb-convo-head">
        <div className="tb-convo-key">
          <span className="tb-convo-mark"><Icon name={isVoice ? 'volume' : isForum ? 'thread' : 'hash'} size={18} /></span>
          <div className="tb-convo-identity">
            <h1 className="tb-convo-title">{channel?.name || 'Channel'}</h1>
            <p className="tb-convo-sub">{server ? server.name : 'Community'} <span aria-hidden="true">·</span> {roomType === 'stage' ? 'Stage' : isVoice ? 'Voice room' : isForum ? 'Forum' : 'Channel'}</p>
          </div>
        </div>
        <div className="tb-convo-actions">
          {channel ? <Music key={channelId} scope="channel" owner={channelId} compact manage /> : null}
          {isForum ? <ContextAction icon={forumHistory ? 'thread' : 'list'} label={forumHistory ? 'Topics' : 'Message history'}
            aria-pressed={forumHistory} onClick={() => setForumHistory(current => !current)} /> : null}
          {onToggleMembers ? <ContextAction icon="users" label={membersOpen ? 'Hide members' : 'Members'}
            aria-pressed={!!membersOpen} onClick={onToggleMembers} /> : null}
          {isVoice ? null : <>
            {!showingTopics ? <ContextAction icon="search" label="Find" onClick={() => { closeThread(); setSearchOpen(true); }} disabled={!messages} /> : null}
            <ContextAction icon="pin" label="Pinned" onClick={() => setPinsOpen(true)} />
          </>}
        </div>
      </header></StageToolbar>;
  if (isVoice) return <section aria-label="Voice room" className="tf-voice-workspace">
    {toolbar}
    <div className="tc-channel-activity" ref={setActivityHost} />
    <div className="tf-voice-stage">
      {error ? <EmberNotice title="Voice room notice" tone="warning" onDismiss={() => setError(null)}>{error}</EmberNotice> : null}
      <VoiceRoom
            serverId={serverId}
            channelId={channelId}
            canDisconnect={can('MOVE_MEMBERS')}
            canStream={can('STREAM')}
            roomType={roomType ?? undefined}
            canSketch={roomType === 'voice'}
            activityHost={activityHost}
            channelName={channel?.name || 'voice'}
            meId={sessionState.user?.id}
          />
    </div>
  </section>;
  return (
    <section aria-label="Channel conversation" ref={conversation} className={'tb-conversation' + (!showingTopics ? ' has-message-stream' : '') + (threadDocked ? ' has-thread-panel' : '')}>
      {toolbar}

      <ConversationHistory readingKey={!showingTopics && !jumpMessage ? conversationPositionKey(backendUrl(), sessionState.user?.id, 'channel', channelId) : undefined} rows={showingTopics ? null : messages} setRows={setMessages} initialMayHaveMore={!showingTopics && initialMayHaveMore}
        onFollowingChange={showingTopics ? undefined : onFollowingChange} fetchOlder={showingTopics ? undefined : fetchOlder}>
        {historySync.needsRetry && <EmberNotice title="Some newer messages haven’t synced" tone="warning">
          <Button tone="quiet" onClick={historySync.retry}>Retry message sync</Button>
        </EmberNotice>}
        {historyError && messages?.length ? <EmberNotice title="Full history couldn’t load" tone="warning">{historyError} <Button tone="quiet" onClick={() => void load()}>Retry history</Button></EmberNotice> : null}
        {error ? <EmberNotice title="Conversation notice" tone="warning" onDismiss={() => setError(null)}>{error}</EmberNotice> : null}
        {typingWho ? <p className="tb-typing" aria-live="polite">{typingWho} is typing…</p> : null}
        {showingTopics ? (
          <ForumTopics channel={channelId} revision={String(forumRevision)} open={openThread} />
        ) : !messages?.length && (historyLoading || historyError) ? (
          <HistoryPlaceholder label="Reading the channel…" error={historyError} onRetry={() => void load()} />
        ) : !messages?.length ? (
          <p className="tb-muted">This channel is quiet. The first message starts it.</p>
        ) : (
          <MessageTimeline
            messages={messages}
            meId={sessionState.user?.id}
            actions={{
              canDeleteOthers,
              resolveMedia: mediaUrl,
              onThread: openThread,
              reportScope: { targetType: 'message', serverId },
              canReplyInThread: canPost,
              onPin: pinAllowed ? (entry, pinned) => {
                const work = pinned
                  ? Api.pinMessage(serverId, channelId, entry.id)
                  : Api.unpinMessage(serverId, channelId, entry.id);
                work.then(() => {
                  setMessages((previous) => (previous || []).map((row) => (
                    row.id === entry.id ? { ...row, pinned } : row
                  )));
                }).catch((e: unknown) => setError(message(e)));
              } : undefined,
              onEdit: beginEdit,
              onDelete: setDeleting,
              onReact: (entry, emoji, active) => {
                const work = active
                  ? Api.unreactChannel(channelId, entry.id, emoji)
                  : Api.reactChannel(channelId, entry.id, emoji);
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

      {!canPost ? <p className="tb-composer tb-muted" role="status">
        {permissionError || (permissions ? 'You can read messages here, but you cannot post.' : 'Checking channel permissions…')}
      </p> : <MessageComposer label={isForum ? 'Start a topic in ' + title : 'Message ' + title} value={editing?.content ?? draft} busy={sending} editing={!!editing} onEditLatest={editLatest}
        skipPreview={skipPreview} onSkipPreview={setSkipPreview} channelBackfill mentionServerId={serverId} mentionViewerId={sessionState.user?.id} slashChannelId={channel?.type === 'text' ? channelId : undefined}
        notice={writeIssue} onDismissNotice={() => setWriteIssue(null)}
        before={attachment.control} onSend={() => void send()} onFile={(file) => void sendFile(file)}
        onCancel={() => { setEditing(null); setWriteIssue(null); }}
        onChange={(value) => {
          if (editing) { setEditing({ ...editing, content: value }); return; }
          updateDraft(value);
          if (value) realtime.channelTyping(channelId);
        }} />}

      {thread ? <ThreadDialog reportScope={{ targetType: 'message', serverId }} key={thread} scopeId={channelId} messageId={thread} meId={sessionState.user?.id}
        history={messages} channelBackfill liveVersion={threadVersion(messages, thread)} load={loadThread} post={canPost ? postReply : undefined}
        onPosted={(row) => {
          setMessages((previous) => receiveMessage(previous, row));
          if (isForum) setForumRevision(current => current + 1);
        }} onClose={closeThread} docked={threadDocked} parentLabel={title} focusRequest={replyFocus} jumpTarget={jumpTarget} /> : null}

      <Dialog open={!!deleting} title="Delete message" description="This removes the message for everyone in the channel."
        onClose={() => setDeleting(null)} actions={<>
          <Button tone="quiet" onClick={() => setDeleting(null)}>Cancel</Button>
          <Button onClick={() => void deleteMessage()} disabled={deletePending}>{deletePending ? 'Deleting…' : 'Delete'}</Button>
        </>} />
      {searchOpen && messages ? <ConversationSearch rows={messages} canLoadEarlier={initialMayHaveMore}
        fetchOlder={fetchOlder} isInHistory={(id) => messages.some((row) => row.id === id)}
        onClose={closeSearch} onOpen={openSearchHit} /> : null}
      <Dialog open={pinsOpen} title="Pinned messages" wide onClose={() => setPinsOpen(false)}>
        {pinsOpen ? <PinsList serverId={serverId} channelId={channelId} canUnpin={pinAllowed} /> : null}
      </Dialog>
    </section>
  );
}
