// One community text channel, rebuilt from zero.
//
// The same engine as the direct conversation - history, the E2EE adapter, the
// shared timeline, the composer - over the channel routes, plus the community
// facts a channel needs: its name and topic from the shared channel tree, and
// the server-computed permissions that decide whether a pin control is
// offered. The server still decides; the client only stops drawing a control
// it knows will be refused.

import { useCallback, useEffect, useRef, useState } from 'react';

import {
  Api, type ChannelRow, type DmMessage,
} from '../platform/api';
import { channelById, loadChannels } from '../platform/channels';
import { channelEvents, encrypted, mediaUrl, realtime } from '../platform/legacy';
import { placeById, places } from '../platform/places';
import { session } from '../platform/session';
import { useStore } from '../platform/useStore';
import { MessageTimeline } from '../features/messages/Timeline';
import { liveReactions, messageRow, receiveMessage } from '../features/messages/rows';
import { ThreadDialog, threadVersion } from '../features/messages/ThreadDialog';
import { Button, Notice } from '../ui/primitives';
import { Icon } from '../ui/Icon';
import { VoiceRoom } from './VoiceRoom';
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

export function ChannelConversation({ serverId, channelId, membersOpen, onToggleMembers }: {
  serverId: string;
  channelId: string;
  membersOpen?: boolean;
  onToggleMembers?: () => void;
}) {
  const sessionState = useStore(session);
  const placeState = useStore(places);
  const [channel, setChannel] = useState<ChannelRow | null>(() => channelById(serverId, channelId));
  const [permissions, setPermissions] = useState<string[] | null>(null);
  const [permissionError, setPermissionError] = useState('');
  const [deleting, setDeleting] = useState<DmMessage | null>(null);
  const [deletePending, setDeletePending] = useState(false);
  const [messages, setMessages] = useState<DmMessage[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [pinsOpen, setPinsOpen] = useState(false);
  const [thread, setThread] = useState<string | null>(null);
  const [typingWho, setTypingWho] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ id: string; content: string } | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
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
    setError(null);
    try {
      const page = await Api.channelMessages(channelId, { limit: 50 });
      const rows = Array.isArray(page) ? page : [];
      setMessages((await encrypted.readRows(rows, channelId)).map(messageRow));
    } catch (e) {
      setError(message(e));
    }
  }

  useEffect(() => { void load(); }, [channelId]);

  useEffect(() => {
    realtime.joinChannel(channelId);
    const keep = (event: unknown) => String(
      (event as { channel_id?: string; channelId?: string }).channel_id
        || (event as { channelId?: string }).channelId || '',
    ) === String(channelId);
    const offs = [
      realtime.on(channelEvents.message, (event) => {
        if (!keep(event)) return;
        encrypted.readRow(event, channelId)
          .then((row) => setMessages((previous) => {
            const next = messageRow(row);
            return receiveMessage(previous, next);
          }))
          .catch(() => {});
      }),
      realtime.on(channelEvents.updated, (event) => {
        if (!keep(event)) return;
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
        const id = (event as { id?: string }).id;
        setMessages((previous) => (previous || []).filter((entry) => entry.id !== id)
          .map((row) => row.threadRootId === id ? { ...row, threadRootId: null } : row));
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
      if (typingTimer.current) clearTimeout(typingTimer.current);
    };
  }, [channelId, sessionState.user?.id]);

  useEffect(() => {
    const box = scroller.current;
    if (box) box.scrollTop = box.scrollHeight;
  }, [messages]);

  async function deliver(payload: unknown): Promise<boolean> {
    if (sending) return false;
    setSending(true);
    setError(null);
    try {
      const sent = await encrypted.send(channelId, payload, (body) => Api.sendChannelMessage(channelId, body));
      if (!sent) return false;
      const opened = await encrypted.readRow(sent, channelId);
      setMessages((previous) => receiveMessage(previous, messageRow(opened)));
      return true;
    } catch (e) {
      setError(message(e));
      return false;
    } finally {
      setSending(false);
    }
  }

  async function send(): Promise<void> {
    const content = draft.trim();
    if (!content || sending) return;
    if (editing) {
      setSending(true);
      setError(null);
      try {
        const updated = await Api.updateChannelMessage(channelId, editing.id, { content });
        setMessages((previous) => (previous || []).map((row) => (
          row.id === editing.id ? { ...row, ...messageRow(updated) } : row
        )));
        setEditing(null);
        setDraft('');
      } catch (e) {
        setError(message(e));
      } finally {
        setSending(false);
      }
      return;
    }
    if (await deliver({ content })) setDraft((current) => current.trim() === content ? '' : current);
  }

  async function sendFile(file: File | undefined): Promise<void> {
    if (!file || sending) return;
    setSending(true);
    setError(null);
    try {
      const uploaded = await encrypted.upload(
        channelId,
        file,
        (plain) => Api.uploadChannelAttachment(channelId, plain),
      );
      const id = typeof uploaded === 'object' && uploaded ? (uploaded as { id?: string }).id : uploaded;
      if (!id) throw new Error('The file was uploaded but the server gave no id for it.');
      const sent = await encrypted.send(
        channelId,
        { content: '', attachmentIds: [id] },
        (body) => Api.sendChannelMessage(channelId, body),
      );
      if (!sent) return;
      const opened = await encrypted.readRow(sent, channelId);
      setMessages((previous) => receiveMessage(previous, messageRow(opened)));
    } catch (e) {
      setError(message(e));
    } finally {
      setSending(false);
      if (fileInput.current) fileInput.current.value = '';
    }
  }

  const loadThread = useCallback((id: string) => Api.channelThread(channelId, id), [channelId]);
  const postReply = useCallback((body: unknown) => Api.sendChannelMessage(channelId, body), [channelId]);

  const title = channel ? '# ' + channel.name : 'Channel';
  const server = (placeState.servers || []).find((entry) => String(entry.id) === String(serverId));
  const can = (permission: string) => permissions?.includes('*') || permissions?.includes(permission) || false;
  const canPost = can('SEND_MESSAGES');
  const canAttach = canPost;
  const canDeleteOthers = can('MANAGE_MESSAGES');
  const pinAllowed = canManage(serverId) && canDeleteOthers;

  async function deleteMessage() {
    if (!deleting || deletePending) return;
    setDeletePending(true);
    try {
      await Api.deleteChannelMessage(channelId, deleting.id);
      setMessages((previous) => (previous || []).filter((row) => row.id !== deleting.id)
        .map((row) => row.threadRootId === deleting.id ? { ...row, threadRootId: null } : row));
      setDeleting(null);
    } catch (failure) { setError(message(failure)); setDeleting(null); }
    finally { setDeletePending(false); }
  }
  const isVoice = !!channel && ['voice', 'stage'].includes(String(channel.type || 'text'));

  return (
    <main className="tb-conversation">
      <header className="tb-convo-head">
        <div className="tb-convo-identity">
          <h1 className="tb-convo-title">{title}</h1>
          <p className="tb-convo-sub">{server ? server.name : 'This community'}</p>
        </div>
        <div className="tb-convo-actions">
          {onToggleMembers ? (
            <Button
              tone="quiet"
              aria-pressed={!!membersOpen}
              onClick={onToggleMembers}
            >
              {membersOpen ? 'Hide members' : 'Members'}
            </Button>
          ) : null}
          {isVoice ? null : <Button tone="quiet" onClick={() => setPinsOpen(true)}>Pinned</Button>}
        </div>
      </header>

      <div className="tb-convo-scroll" ref={scroller}>
        {error ? <Notice tone="bad">{error}</Notice> : null}
        {typingWho ? <p className="tb-typing" aria-live="polite">{typingWho} is typing…</p> : null}
        {isVoice ? (
          <VoiceRoom
            serverId={serverId}
            channelId={channelId}
            channelName={channel?.name || 'voice'}
            meId={sessionState.user?.id}
          />
        ) : messages === null ? (
          <p className="tb-muted" role="status">Reading the channel…</p>
        ) : messages.length === 0 ? (
          <p className="tb-muted">This channel is quiet. The first message starts it.</p>
        ) : (
          <MessageTimeline
            messages={messages}
            meId={sessionState.user?.id}
            actions={{
              canDeleteOthers,
              resolveMedia: mediaUrl,
              onThread: (entry) => setThread(entry.threadRootId || entry.id),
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
              onEdit: (entry) => {
                setEditing({ id: entry.id, content: entry.content || '' });
                setDraft(entry.content || '');
              },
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
      </div>

      {editing && canPost ? (
        <div className="tb-editing" role="status">
          <span>Editing a message.</span>
          <Button tone="quiet" onClick={() => { setEditing(null); setDraft(''); }}>Cancel</Button>
        </div>
      ) : null}
      {isVoice ? null : !canPost ? <p className="tb-composer tb-muted" role="status">
        {permissionError || (permissions ? 'You can read messages here, but you cannot post.' : 'Checking channel permissions…')}
      </p> : <form
        className="tb-composer"
        onSubmit={(event) => { event.preventDefault(); void send(); }}
      >
        <input
          ref={fileInput}
          type="file"
          hidden
          onChange={(event) => void sendFile(event.target.files?.[0])}
          aria-label="Attach a file"
        />
        {canAttach ? <Button tone="quiet" onClick={() => fileInput.current?.click()} aria-label="Attach a file">
          <Icon name="plus" size={16} />
        </Button> : null}
        <textarea
          className="tb-composer-input"
          rows={1}
          value={draft}
          onChange={(event) => {
            setDraft(event.target.value);
            // The client throttles; the gateway relays and stores nothing.
            if (event.target.value) realtime.channelTyping(channelId);
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey) {
              event.preventDefault();
              void send();
            }
          }}
          placeholder={'Message ' + title}
          aria-label={'Message ' + title}
        />
        <Button type="submit" disabled={!draft.trim() || sending}>
          {sending ? 'Sending…' : 'Send'}
        </Button>
      </form>}

      {thread ? <ThreadDialog key={thread} scopeId={channelId} messageId={thread} meId={sessionState.user?.id}
        liveVersion={threadVersion(messages, thread)} load={loadThread} post={canPost ? postReply : undefined}
        onPosted={(row) => setMessages((previous) => receiveMessage(previous, row))} onClose={() => setThread(null)} /> : null}

      <Dialog open={!!deleting} title="Delete message" description="This removes the message for everyone in the channel."
        onClose={() => setDeleting(null)} actions={<>
          <Button tone="quiet" onClick={() => setDeleting(null)}>Cancel</Button>
          <Button onClick={() => void deleteMessage()} disabled={deletePending}>{deletePending ? 'Deleting…' : 'Delete'}</Button>
        </>} />
      <Dialog open={pinsOpen} title="Pinned messages" wide onClose={() => setPinsOpen(false)}>
        {pinsOpen ? <PinsList serverId={serverId} channelId={channelId} canUnpin={pinAllowed} /> : null}
      </Dialog>
    </main>
  );
}
