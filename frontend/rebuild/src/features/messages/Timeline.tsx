// The message timeline, shared by direct messages and (next) channels.
//
// It draws what the server sent and owns only presentation: grouping,
// day separators, attachments, reactions and the hover actions. Every action
// is a callback - the timeline never fetches, and it never decides what a
// reader may do. Media is resolved by the caller, so this module stays free of
// the platform bridge and can be tested on its own.

import { useEffect, useState, type ReactNode } from 'react';

import type { DmAttachment, DmMessage } from '../../platform/api';
import { Menu, type MenuItem } from '../../ui/overlays';

const GROUP_WINDOW_MS = 5 * 60 * 1000;
const QUICK_REACTIONS = ['👍', '❤️', '🔥', '🎉', '👀'];

export interface TimelineActions {
  onPin?: (message: DmMessage, pinned: boolean) => void;
  onDelete?: (message: DmMessage) => void;
  onEdit?: (message: DmMessage) => void;
  onReact?: (message: DmMessage, emoji: string, active: boolean) => void;
  resolveMedia?: (address: string) => Promise<string>;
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

function timeOf(message: DmMessage): string {
  const date = stampOf(message);
  return date ? date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : '';
}

function sizeOf(bytes?: number): string {
  const value = Number(bytes);
  if (!Number.isFinite(value) || value <= 0) return '';
  if (value < 1024) return value + ' B';
  if (value < 1024 * 1024) return Math.round(value / 1024) + ' KB';
  return (value / 1024 / 1024).toFixed(1) + ' MB';
}

function Attachment({ attachment, resolveMedia }: {
  attachment: DmAttachment;
  resolveMedia?: (address: string) => Promise<string>;
}) {
  const name = attachment.filename || 'Attachment';
  const isImage = String(attachment.content_type || '').startsWith('image/');
  const [source, setSource] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!isImage || !resolveMedia || !attachment.id) return;
    let live = true;
    let made: string | null = null;
    resolveMedia(attachment.url || '/api/attachments/' + attachment.id)
      .then((url) => {
        if (!live) {
          if (typeof URL.revokeObjectURL === 'function') URL.revokeObjectURL(url);
          return;
        }
        made = url;
        setSource(url);
      })
      .catch(() => { if (live) setFailed(true); });
    return () => {
      live = false;
      if (made && typeof URL.revokeObjectURL === 'function') URL.revokeObjectURL(made);
    };
  }, [attachment.id, attachment.url, isImage, resolveMedia]);

  if (isImage && source) {
    return (
      <a className="tb-attachment" href={source} target="_blank" rel="noreferrer">
        <img className="tb-attachment-image" src={source} alt={name} loading="lazy" />
      </a>
    );
  }
  return (
    <span className="tb-attachment">
      {isImage && failed ? 'A picture that could not be opened: ' : ''}
      {name}
      {attachment.size ? ' · ' + sizeOf(attachment.size) : ''}
    </span>
  );
}

function MessageRow({ message, continued, mine, actions }: {
  message: DmMessage;
  continued: boolean;
  mine: boolean;
  actions: TimelineActions;
}) {
  const [menuAt, setMenuAt] = useState<{ x: number; y: number; kind: 'actions' | 'reactions' } | null>(null);

  const items: MenuItem[] = [];
  if (message.content) {
    items.push({
      label: 'Copy text',
      onSelect: () => { void navigator.clipboard?.writeText(message.content || ''); },
    });
  }
  if (actions.onPin) {
    items.push({
      label: message.pinned ? 'Unpin message' : 'Pin message',
      onSelect: () => actions.onPin?.(message, !message.pinned),
    });
  }
  if (mine && !message.pending && (actions.onEdit || actions.onDelete)) {
    items.push({ separator: true });
    if (actions.onEdit) {
      items.push({ label: 'Edit message', onSelect: () => actions.onEdit?.(message) });
    }
    if (actions.onDelete) {
      items.push({ label: 'Delete message', danger: true, onSelect: () => actions.onDelete?.(message) });
    }
  }

  const reactions = message.reactions || [];

  return (
    <article className={'tb-msg' + (continued ? ' tb-msg--continued' : '') + (message.pending ? ' is-pending' : '')}>
      {continued ? null : (
        <span className="tb-msg-face" aria-hidden="true">
          {message.authorAvatar
            ? <img className="tb-msg-avatar" src={message.authorAvatar} alt="" width="34" height="34" />
            : <span className="tb-msg-avatar tb-msg-avatar--fallback">{String(message.authorName || '?').slice(0, 1).toUpperCase()}</span>}
        </span>
      )}
      <div className="tb-msg-main">
        {continued ? null : (
          <div className="tb-msg-head">
            <span className="tb-msg-author">{message.authorName || 'Someone'}</span>
            {message.authorIsBot ? <span className="tb-msg-bot">BOT</span> : null}
            <time className="tb-msg-time">{timeOf(message)}</time>
            {message.pinned ? <span className="tb-msg-pin" title="Pinned">📌</span> : null}
          </div>
        )}
        {message.unreadable ? (
          <p className="tb-msg-text tb-msg-text--muted">{message.content || 'This message could not be opened on this device.'}</p>
        ) : message.content ? (
          <p className="tb-msg-text">{message.content}</p>
        ) : null}
        {(message.attachments || []).map((attachment, index) => (
          <Attachment key={(attachment.id || 'file') + index} attachment={attachment} resolveMedia={actions.resolveMedia} />
        ))}
        {reactions.length ? (
          <div className="tb-reactions">
            {reactions.map((reaction) => {
              const active = reaction.me === true;
              return (
                <button
                  key={reaction.emoji || 'feeling'}
                  type="button"
                  className={'tb-reaction' + (active ? ' is-mine' : '')}
                  aria-pressed={active}
                  onClick={() => actions.onReact?.(message, reaction.emoji || '', active)}
                >
                  {reaction.emoji} {reaction.count || (reaction.users || []).length || 1}
                </button>
              );
            })}
          </div>
        ) : null}
        {message.editedAt ? <span className="tb-msg-edited">edited</span> : null}
        {message.pending ? <span className="tb-msg-edited">sending…</span> : null}
      </div>
      <div className="tb-msg-tools">
        {actions.onReact ? (
          <button
            type="button" className="tb-tool" aria-label="React to this message"
            onClick={(event) => setMenuAt({ x: event.clientX || 0, y: event.clientY || 0, kind: 'reactions' })}
          >☺</button>
        ) : null}
        {items.length ? (
          <button
            type="button" className="tb-tool" aria-label="More actions for this message"
            onClick={(event) => setMenuAt({ x: event.clientX || 0, y: event.clientY || 0, kind: 'actions' })}
          >⋯</button>
        ) : null}
      </div>
      {menuAt ? (
        <Menu
          x={menuAt.x}
          y={menuAt.y}
          onClose={() => setMenuAt(null)}
          label={menuAt.kind === 'reactions' ? 'React' : 'Message actions'}
          items={menuAt.kind === 'reactions'
            ? QUICK_REACTIONS.map((emoji) => ({
              label: emoji,
              onSelect: () => actions.onReact?.(message, emoji, false),
            }))
            : items}
        />
      ) : null}
    </article>
  );
}

export function MessageTimeline({ messages, meId, actions = {} }: {
  messages: DmMessage[];
  meId?: string;
  actions?: TimelineActions;
}) {
  // One pass: a day separator when the day changes, a compact row when the
  // same person keeps talking within the grouping window.
  const out: ReactNode[] = [];
  let last = '';
  let prev: DmMessage | null = null;
  for (const message of messages) {
    const day = dayKey(message);
    if (day && day !== last) {
      last = day;
      out.push(
        <div key={'day-' + day} className="tb-daysep" role="separator">
          <span>{readableDay(day)}</span>
        </div>,
      );
    }
    const previousAt = prev ? stampOf(prev) : null;
    const at = stampOf(message);
    const continued = !!prev && String(prev.authorId) === String(message.authorId)
      && !!previousAt && !!at && at.getTime() - previousAt.getTime() < GROUP_WINDOW_MS;
    out.push(
      <MessageRow
        key={message.id}
        message={message}
        continued={continued}
        mine={!!meId && String(message.authorId) === String(meId)}
        actions={actions}
      />,
    );
    prev = message;
  }

  return <div className="tb-timeline">{out}</div>;
}
