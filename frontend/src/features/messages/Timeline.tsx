// The message timeline, shared by direct messages and channels.
//
// Consecutive messages from one author inside the grouping window are one
// container, not a stack of near-identical blocks: the face and the name are
// said once, and each further line is just its words. A gap, another author
// or a new day starts a new container.
//
// It draws what the server sent and owns only presentation. Every action is a
// callback - the timeline never fetches, and it never decides what a reader
// may do. Media is resolved by the caller, so this module stays free of the
// platform bridge and can be tested on its own.

import { useEffect, useId, useState, type CSSProperties, type ReactNode } from 'react';

import type { DmAttachment, DmMessage } from '../../platform/api';
import { useDirectionalSwipe } from '../../ui/useDirectionalSwipe';
import { Icon } from '../../ui/Icon';
import { Link } from '../../ui/Link';
import { hasNativeContext, keyboardContext, useContextHold } from '../../ui/contextTrigger';
import { Menu, type MenuItem } from '../../ui/overlays';
import { CommunityEmojiPicker, EmojiText, useCommunityEmojis } from '../community/CommunityEmoji';
import { ReportDialog, type MessageReportScope } from '../reports/ReportDialog';
import { MessageEmbeds } from './Embeds';
import { MessageText } from './MessageText';
import './timeline-actions.css';

const GROUP_WINDOW_MS = 5 * 60 * 1000;
const QUICK_REACTIONS = ['👍', '❤️', '🔥', '🎉', '👀'];

export interface TimelineActions {
  canDeleteOthers?: boolean;
  reportScope?: MessageReportScope;
  onPin?: (message: DmMessage, pinned: boolean) => void;
  onDelete?: (message: DmMessage) => void;
  onEdit?: (message: DmMessage) => void;
  onReact?: (message: DmMessage, emoji: string, active: boolean) => void;
  onThread?: (message: DmMessage, reply?: boolean) => void;
  canReplyInThread?: boolean;
  resolveMedia?: (address: string) => Promise<string | null>;
}

function stampOf(message: DmMessage): Date | null {
  const date = message.createdAt ? new Date(message.createdAt) : null;
  return date && !Number.isNaN(date.getTime()) ? date : null;
}

function dayKey(message: DmMessage): string {
  const date = stampOf(message);
  return date ? date.toDateString() : '';
}

function readableDay(key: string): string {
  const today = new Date().toDateString();
  const yesterday = new Date(Date.now() - 86_400_000).toDateString();
  if (key === today) return 'Today';
  if (key === yesterday) return 'Yesterday';
  return new Date(key).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
}

function timeOf(message: DmMessage, compact = false): string {
  const date = stampOf(message);
  return date ? date.toLocaleTimeString([], compact
    ? { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }
    : { hour: 'numeric', minute: '2-digit' }) : '';
}

function sizeOf(bytes?: number): string {
  const value = Number(bytes);
  if (!Number.isFinite(value) || value <= 0) return '';
  if (value < 1024) return value + ' B';
  if (value < 1024 * 1024) return Math.round(value / 1024) + ' KB';
  return (value / 1024 / 1024).toFixed(1) + ' MB';
}

function isImageAttachment(attachment: DmAttachment): boolean {
  return String(attachment.mime || attachment.content_type || attachment.contentType || '').startsWith('image/');
}

function Attachment({ attachment, resolveMedia }: {
  attachment: DmAttachment;
  resolveMedia?: (address: string) => Promise<string | null>;
}) {
  const name = attachment.filename || attachment.name || 'Attachment';
  const address = attachment.url || (attachment.id ? '/api/attachments/' + encodeURIComponent(attachment.id) : '');
  const isImage = isImageAttachment(attachment);
  const [source, setSource] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    setSource(null);
    setFailed(false);
    if (!isImage || !resolveMedia || !address) return;
    let live = true;
    resolveMedia(address)
      .then((url) => { if (live) { if (url) setSource(url); else setFailed(true); } })
      .catch(() => { if (live) setFailed(true); });
    // The existing resolver caches object URLs across callers; it owns revocation.
    return () => { live = false; };
  }, [address, isImage, resolveMedia]);

  async function download() {
    if (!resolveMedia || !address || downloading) return;
    setDownloading(true);
    setFailed(false);
    try {
      const url = await resolveMedia(address);
      if (!url) throw new Error('No attachment returned');
      const link = document.createElement('a');
      link.href = url;
      link.download = name;
      link.rel = 'noreferrer';
      document.body.append(link);
      link.click();
      link.remove();
    } catch {
      setFailed(true);
    } finally {
      setDownloading(false);
    }
  }

  if (isImage && source) {
    return (
      <a className="tb-attachment" href={source} target="_blank" rel="noreferrer">
        <img className="tb-attachment-image" src={source} alt={name} loading="lazy" />
      </a>
    );
  }
  const label = name + (attachment.size ? ' · ' + sizeOf(attachment.size) : '');
  return (
    <div>
      {address && resolveMedia ? <button className="tb-attachment tb-attachment-download" type="button"
        disabled={downloading} onClick={() => void download()}
        aria-label={'Download ' + name}><Icon name="download" size={15} />
        {downloading ? 'Opening…' : label}</button>
        : <span className="tb-attachment">{label}</span>}
      {failed ? <span className="tb-muted" role="status"> This attachment could not be opened.</span> : null}
    </div>
  );
}

// One line inside a container. It carries its own actions, because each line
// is a message even when they share a face.
function MessageLine({ message, mine, continuation, actions }: {
  message: DmMessage;
  mine: boolean;
  continuation: boolean;
  actions: TimelineActions;
}) {
  const custom = useCommunityEmojis();
  const replyable = !message.pending && !!actions.onThread && !!actions.canReplyInThread;
  const swipe = useDirectionalSwipe('right', replyable ? () => actions.onThread?.(message, true) : undefined, true);
  const [reporting, setReporting] = useState(false);
  const [emojiPicker, setEmojiPicker] = useState(false);
  const [menuAt, setMenuAt] = useState<{ x: number; y: number; kind: 'actions' | 'reactions'; origin: HTMLElement } | null>(null);
  function openMenu(anchor: HTMLButtonElement, kind: 'actions' | 'reactions') {
    const rect = anchor.getBoundingClientRect();
    setMenuAt({ x: rect.right - 195, y: rect.bottom + 5, kind, origin: anchor });
  }

  const items: MenuItem[] = [];
  if (message.content) {
    items.push({
      label: 'Copy text', icon: <Icon name="copy" />,
      onSelect: () => { void navigator.clipboard?.writeText(message.content || ''); },
    });
  }
  if (actions.onThread && !message.pending) {
    items.push({ label: 'Open thread', icon: <Icon name="thread" />, onSelect: () => actions.onThread?.(message) });
    if (actions.canReplyInThread) items.push({ label: 'Reply in thread', icon: <Icon name="reply" />, onSelect: () => actions.onThread?.(message, true) });
  }
  if (actions.onPin && !message.pending) {
    items.push({
      label: message.pinned ? 'Unpin message' : 'Pin message',
      icon: <Icon name={message.pinned ? 'pin-off' : 'pin'} />,
      onSelect: () => actions.onPin?.(message, !message.pinned),
    });
  }
  if (actions.reportScope && message.authorId && !mine && !message.pending) {
    items.push({ label: 'Report message', icon: <Icon name="flag" />, onSelect: () => setReporting(true) });
  }
  const canEdit = mine && !message.unreadable && !!message.content && actions.onEdit;
  const canDelete = (mine || actions.canDeleteOthers) && actions.onDelete;
  if (!message.pending && (canEdit || canDelete)) {
    if (items.length) items.push({ separator: true });
    if (canEdit) items.push({ label: 'Edit message', icon: <Icon name="edit" />, onSelect: () => actions.onEdit?.(message) });
    if (canDelete) items.push({ label: 'Delete message', icon: <Icon name="trash" />, danger: true, onSelect: () => actions.onDelete?.(message) });
  }

  const react = (emoji: string) => actions.onReact?.(message, emoji,
    message.reactions?.some(reaction => reaction.emoji === emoji && (reaction.me ?? reaction.mine) === true) ?? false);
  const hasActions = !!(items.length || actions.onReact);
  const hold = useContextHold(({ origin, x, y }) => setMenuAt({ x, y, origin, kind: 'actions' }),
    target => hasActions && !hasNativeContext(target) && window.getSelection()?.isCollapsed !== false);
  const reactionItems: MenuItem[] = QUICK_REACTIONS.map(emoji => ({
    label: emoji,
    checked: message.reactions?.some(reaction => reaction.emoji === emoji && (reaction.me ?? reaction.mine) === true) ?? false,
    onSelect: () => react(emoji),
  }));
  if (custom.length) reactionItems.push({ separator: true }, { label: 'Community emojis', onSelect: () => setEmojiPicker(true) });
  const files = message.attachments || [];
  const attachments = files.map((attachment, index) => (
    <Attachment key={(attachment.id || 'file') + index} attachment={attachment} resolveMedia={actions.resolveMedia} />
  ));
  return (
    <div
      className={'tb-msg-line' + (continuation ? ' tb-msg-line--continued' : '') + (message.pending ? ' is-pending' : '') + (items.length || actions.onReact ? ' has-tools' : '')}
      data-chat-message={message.id}
      data-swipe-reply={replyable ? '' : undefined}
      data-swipe-active={swipe.offset > 0 ? '' : undefined}
      style={swipe.offset > 0 ? { '--reply-shift': swipe.offset + 'px' } as CSSProperties : undefined}
      {...swipe.handlers}
      {...hold.handlers}
      tabIndex={-1}
      onKeyDown={(event) => {
        const tools = event.target instanceof Element && event.target.closest('.tb-msg-tools');
        if (hasActions && (!hasNativeContext(event.target) || tools) && window.getSelection()?.isCollapsed !== false) {
          keyboardContext(event, ({ origin, x, y }) => setMenuAt({ x, y, origin, kind: 'actions' }));
        }
      }}
      onContextMenu={(event) => {
        if (hasNativeContext(event.target) || window.getSelection()?.isCollapsed === false || !hasActions) return;
        event.preventDefault();
        if (hold.triggered()) return;
        const origin = event.currentTarget;
        origin.focus({ preventScroll: true });
        setMenuAt({ x: event.clientX, y: event.clientY, kind: 'actions', origin });
      }}
    >
      {swipe.offset > 0 && <span className="tb-swipe-reply-icon" aria-hidden="true"><Icon name="reply" size={18} /></span>}
      {continuation && message.createdAt ? (
        <time className="tb-msg-continuation-time" dateTime={message.createdAt}
          title={stampOf(message)?.toLocaleString()}>{timeOf(message, true)}</time>
      ) : null}
      {message.threadRootId && actions.onThread ? <button type="button" className="tb-thread-link"
        onClick={() => actions.onThread?.(message)}><Icon name="message" size={13} /> Part of a thread</button> : null}
      {message.unreadable ? (
        <p className="tb-msg-text tb-msg-text--muted">
          {message.content || 'This message could not be opened on this device.'}
        </p>
      ) : message.content ? (
        <p className="tb-msg-text"><MessageText text={message.content} /></p>
      ) : null}
      {files.length > 1 && files.every(isImageAttachment)
        ? <div className="tb-photo-grid">{attachments}</div> : attachments}
      <MessageEmbeds message={message} />
      {(message.reactions || []).length ? (
        <div className="tb-reactions">
          {message.reactions?.map((reaction) => {
            const active = (reaction.me ?? reaction.mine) === true;
            return (
              <button
                key={reaction.emoji || 'feeling'}
                type="button"
                className={'tb-reaction' + (active ? ' is-mine' : '')}
                aria-pressed={active}
                onClick={() => actions.onReact?.(message, reaction.emoji || '', active)}
              >
                <EmojiText text={reaction.emoji || ''} /> {reaction.count || (reaction.users || []).length || 1}
              </button>
            );
          })}
        </div>
      ) : null}
      {!message.threadRootId && !!message.replyCount && actions.onThread
        ? <button type="button" className="tb-thread-link" onClick={() => actions.onThread?.(message)}>
          <Icon name="message" size={13} /> {message.replyCount} {message.replyCount === 1 ? 'reply' : 'replies'}
        </button> : null}
      {message.pinned || message.editedAt || message.pending ? <span className="tb-msg-meta">
        {message.pinned ? <span className="tb-msg-pin" title="Pinned"><Icon name="pin" size={12} /> Pinned</span> : null}
        {message.editedAt ? <span title="Edited">Edited</span> : null}
        {message.pending ? <span role="status">Sending…</span> : null}
      </span> : null}

      <div className="tb-msg-tools">
        {actions.onReact ? (
          <button
            type="button" className="tb-tool tb-reaction-shortcut" aria-label="React to this message"
            aria-haspopup="menu" aria-expanded={menuAt?.kind === 'reactions'}
            onClick={(event) => openMenu(event.currentTarget, 'reactions')}
          ><Icon name="smile" size={15} /></button>
        ) : null}
        {items.length || actions.onReact ? (
          <button
            type="button" className="tb-tool" aria-label="More actions for this message"
            aria-haspopup="menu" aria-expanded={menuAt?.kind === 'actions'}
            onClick={(event) => openMenu(event.currentTarget, 'actions')}
          ><Icon name="more" size={15} /></button>
        ) : null}
      </div>
      {menuAt ? (
        <Menu
          key={menuAt.kind}
          x={menuAt.x}
          y={menuAt.y}
          returnFocus={menuAt.origin}
          onClose={() => { hold.reset(); setMenuAt(null); }}
          label={menuAt.kind === 'reactions' ? 'React' : 'Message actions'}
          items={menuAt.kind === 'reactions' ? reactionItems : actions.onReact ? [
            { label: 'Add reaction', icon: <Icon name="smile" />, onSelect: () => setMenuAt({ ...menuAt, kind: 'reactions' }) },
            ...(items.length ? [{ separator: true }, ...items] : []),
          ] : items}
        />
      ) : null}
      {reporting && actions.reportScope ? <ReportDialog title="Report message"
        target={{ ...actions.reportScope, targetId: message.id }} encrypted={message.encrypted}
        close={() => setReporting(false)} /> : null}
      {emojiPicker ? <CommunityEmojiPicker reaction onClose={() => setEmojiPicker(false)} onPick={token => {
        setEmojiPicker(false);
        react(token);
      }} /> : null}
    </div>
  );
}

// One container: the face and name said once, then a line per message.
function MessageGroup({ messages, meId, actions, mobileDm }: {
  messages: DmMessage[];
  meId?: string;
  actions: TimelineActions;
  mobileDm?: boolean;
}) {
  const first = messages[0] as DmMessage;
  const authorLabel = useId();
  const [avatar, setAvatar] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    setAvatar(null);
    if (first.authorAvatar && actions.resolveMedia) actions.resolveMedia(first.authorAvatar)
      .then((url) => { if (live) setAvatar(url); }).catch(() => {});
    return () => { live = false; };
  }, [first.authorAvatar, actions.resolveMedia]);
  const mine = (message: DmMessage) => !!meId && String(message.authorId) === String(meId);

  return (
    <div className="tb-msg" role="group" aria-labelledby={authorLabel}
      data-dm-side={mobileDm ? (mine(first) ? 'own' : 'incoming') : undefined}>
      <span className="tb-msg-face" aria-hidden="true">
        {avatar
          ? <img className="tb-msg-avatar" src={avatar} alt="" width="34" height="34" />
          : <span className="tb-msg-avatar tb-msg-avatar--fallback">{String(first.authorName || '?').slice(0, 1).toUpperCase()}</span>}
      </span>
      <div className="tb-msg-main">
        <div className="tb-msg-head">
          {first.authorId && !first.authorIsBot && !first.pending ? <Link className="tb-msg-author tb-msg-profile-link" id={authorLabel}
            to={'/users/' + encodeURIComponent(first.authorId)}>{first.authorName || 'Someone'}</Link>
            : <span className="tb-msg-author" id={authorLabel}>{first.authorName || 'Someone'}</span>}
          {first.authorIsBot ? <span className="tb-msg-bot">BOT</span> : null}
          {first.createdAt ? <time className="tb-msg-time" dateTime={first.createdAt}
            title={stampOf(first)?.toLocaleString()}>{timeOf(first)}</time> : null}
        </div>
        <div className="tb-msg-chain">
          {messages.map((message, index) => (
            <MessageLine key={message.id} message={message} mine={mine(message)} continuation={index > 0} actions={actions} />
          ))}
        </div>
      </div>
    </div>
  );
}

export function MessageTimeline({ messages, meId, actions = {}, hideDaySeparators, mobileDm }: {
  messages: DmMessage[];
  meId?: string;
  actions?: TimelineActions;
  hideDaySeparators?: boolean;
  mobileDm?: boolean;
}) {
  // One pass: a day separator when the day changes, and a new container only
  // when the author changes or the last message is older than the window.
  const out: ReactNode[] = [];
  let lastDay = '';
  let group: DmMessage[] = [];

  const flush = () => {
    if (!group.length) return;
    out.push(<MessageGroup key={'group-' + (group[0] as DmMessage).id} messages={group} meId={meId} actions={actions} mobileDm={mobileDm} />);
    group = [];
  };

  for (const message of messages) {
    const day = dayKey(message);
    if (day && day !== lastDay) {
      flush();
      lastDay = day;
      if (!hideDaySeparators) out.push(
        <div key={'day-' + day} className="tb-daysep" role="separator">
          <span>{readableDay(day)}</span>
        </div>,
      );
    }
    const previous = group[group.length - 1];
    const previousAt = previous ? stampOf(previous) : null;
    const at = stampOf(message);
    const gap = previousAt && at ? at.getTime() - previousAt.getTime() : -1;
    const close = !!previous && !!message.authorId
      && String(previous.authorId) === String(message.authorId)
      && (previous.threadRootId ?? null) === (message.threadRootId ?? null)
      && gap >= 0 && gap < GROUP_WINDOW_MS;
    if (close) group.push(message);
    else { flush(); group = [message]; }
  }
  flush();

  return <div className={mobileDm ? 'tb-timeline tb-dm-bubbles' : 'tb-timeline'}>{out}</div>;
}
