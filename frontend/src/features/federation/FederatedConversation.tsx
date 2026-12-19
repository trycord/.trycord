import { Fragment, useEffect, useRef, useState } from 'react';
import { StageToolbar } from '../../app/StageToolbar';
import { ContinuumApi as Continuum, type FederatedPlace, type OutgoingRelay, type RelayedMessage } from '../../platform/developerApi';
import { MessageComposer } from '../messages/Composer';
import { Icon } from '../../ui/Icon';
import { Button, ContextAction, Notice } from '../../ui/primitives';
import { Dialog } from '../../ui/overlays';
import { DateLabel, readable } from '../../screens/PageDirectory';
import './federated-workspace.css';

const MESSAGE_LIMIT = 2000;
function statusLabel(row: OutgoingRelay) {
  if (row.state === 'accepted' || row.deleted) return null;
  if (row.state === 'refused') return 'Not posted';
  if (row.state === 'removed') return 'Removed by the server';
  if (row.state === 'pending') {
    if (row.delivery_state === 'failed') return 'Could not send';
    if (row.delivery_state === 'retrying') return 'Connection interrupted. Retrying…';
    if (row.delivery_state === 'unconfirmed'
      || (!row.delivery_state && Date.now() - Date.parse(row.created_at || '') >= 45000)) {
      return 'Delivery not confirmed';
    }
    return 'Sending…';
  }
  return 'Delivery status unavailable';
}
const timeFormat = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });
function messageDate(value?: string) {
  const ms = Date.parse(value || '');
  return Number.isFinite(ms) ? new Date(ms) : null;
}

function RelayTime({ date }: { date: Date | null }) {
  return date ? <time className="tb-msg-time" dateTime={date.toISOString()} title={date.toLocaleString()}>
    {timeFormat.format(date)}
  </time> : null;
}

type Reply = { id: string; title: string };
type Row = { side: 'remote'; row: RelayedMessage } | { side: 'local'; row: OutgoingRelay };

export function FederatedConversation({ place, channel, draftValue, onDraft }: {
  place: FederatedPlace; channel: NonNullable<FederatedPlace['channels']>[number];
  draftValue?: string; onDraft?: (value: string) => void;
}) {
  const [messages, setMessages] = useState<Row[] | null>(null);
  const [readError, setReadError] = useState('');
  const [writing, setWriting] = useState(false);
  const [localDraft, setLocalDraft] = useState('');
  const draft = draftValue ?? localDraft;
  const setDraft = onDraft ?? setLocalDraft;
  const [reply, setReply] = useState<Reply | null>(null);
  const [editing, setEditing] = useState<OutgoingRelay | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [deleting, setDeleting] = useState<OutgoingRelay | null>(null);
  const [failure, setFailure] = useState('');
  const [notice, setNotice] = useState('');
  const [focus, setFocus] = useState(0);
  const [revision, setRevision] = useState(0);
  const [away, setAway] = useState(false);
  const history = useRef<HTMLDivElement>(null);
  const nearBottom = useRef(true);
  const writeLock = useRef(false);
  const canWrite = place.relationship === 'joined' && channel.canPost === true && messages !== null && !readError;
  const refresh = () => setRevision(value => value + 1);
  function jumpToLatest() {
    nearBottom.current = true;
    setAway(false);
    if (history.current) history.current.scrollTop = history.current.scrollHeight;
  }

  useEffect(() => {
    let pending = false;
    let lastReadAt = 0;
    let awaitingReceipt = false;
    const controller = new AbortController();
    async function read() {
      if (pending) return;
      pending = true;
      lastReadAt = Date.now();
      try {
        const [incoming, outgoing] = await Promise.all([
          Continuum.messages(place, controller.signal, channel.id), Continuum.outgoing(place, controller.signal, channel.id),
        ]);
        if (controller.signal.aborted) return;
        const rows: Row[] = [
          ...incoming.filter(row => row.origin_channel_id === channel.id).map(row => ({ side: 'remote' as const, row })),
          ...outgoing.filter(row => row.origin_channel_id === channel.id).map(row => ({ side: 'local' as const, row })),
        ];
        rows.sort((a, b) => String(a.row.created_at || '').localeCompare(String(b.row.created_at || '')));
        awaitingReceipt = outgoing.some(row => row.origin_channel_id === channel.id
          && row.state === 'pending' && statusLabel(row) === 'Sending…');
        setMessages(rows);
        setReadError('');
      } catch (error) {
        if (!controller.signal.aborted) { setReadError(readable(error)); setMessages(null); }
      } finally { pending = false; }
    }
    void read();
    const visible = () => { if (document.visibilityState === 'visible') void read(); };
    const timer = setInterval(() => {
      if (Date.now() - lastReadAt >= (awaitingReceipt ? 4000 : 20000)) visible();
    }, 4000);
    document.addEventListener('visibilitychange', visible);
    return () => { controller.abort(); clearInterval(timer); document.removeEventListener('visibilitychange', visible); };
  }, [place.originInstanceId, place.originCommunityId, channel.id, revision]);

  useEffect(() => {
    if (history.current && nearBottom.current) history.current.scrollTop = history.current.scrollHeight;
  }, [messages]);

  async function perform(operation: () => Promise<void>) {
    if (writeLock.current) return;
    writeLock.current = true;
    setWriting(true); setFailure(''); setNotice('');
    try { await operation(); refresh(); }
    catch (error) { setFailure(readable(error)); }
    finally { writeLock.current = false; setWriting(false); }
  }

  function send() {
    const content = (editing ? editDraft : draft).trim();
    if (!canWrite || !content || content.length > MESSAGE_LIMIT) return;
    void perform(async () => {
      if (editing) {
        await Continuum.editOutgoing(editing.id, content);
        setEditing(null); setEditDraft(''); setNotice('Edit saved here and queued for the origin.');
      } else {
        await Continuum.post(place, channel.id, content, reply?.id);
        setDraft(''); setReply(null);
        jumpToLatest();
      }
    });
  }

  function remove() {
    if (!deleting) return;
    void perform(async () => {
      await Continuum.deleteOutgoing(deleting.id);
      if (editing?.id === deleting.id) { setEditing(null); setEditDraft(''); }
      setDeleting(null); setNotice('Removed locally; the origin’s copy may update later.');
    });
  }

  function replyLabel(root?: string) {
    if (!root) return null;
    const candidate = messages?.find(message => message.side === 'remote' && message.row.origin_message_id === root);
    const parent = candidate?.side === 'remote' && !candidate.row.deleted ? candidate.row : null;
    const name = parent?.author_display_name || parent?.author_username;
    return <p className="tc-fed-reply"><Icon name="reply" size={13} />{name ? 'In reply to ' + name : 'Reply to an earlier message'}</p>;
  }

  return <section className="tb-conversation tc-fed-workspace" aria-label="Federated conversation">
    <StageToolbar><header className="tb-convo-head">
      <div className="tb-convo-key"><span className="tb-convo-mark"><Icon name="hash" size={18} /></span>
        <div className="tb-convo-identity"><h1 className="tb-convo-title">{channel.name}</h1>
          <p className="tb-convo-sub">{place.name} · Federated</p>
        </div></div>
      <div className="tb-convo-actions"><ContextAction icon="refresh" label="Refresh relayed messages" onClick={refresh} /></div>
    </header></StageToolbar>
    <aside className="tc-fed-origin" aria-label="Channel origin">
      <div className="tc-fed-lane tc-fed-origin-inner">
        <Icon name="globe" size={17} />
        <div><p>Hosted by <strong>{place.originName || 'a remote instance'}</strong></p>
          <small>The origin controls access and may store messages you send.</small></div>
        {channel.canPost !== true ? <span className="tc-fed-read-badge">Read-only here</span> : null}
      </div>
    </aside>
    <div className="tc-fed-history-frame">
      <div className="tb-convo-scroll tc-fed-history" ref={history} tabIndex={0} aria-label="Relayed message history"
        onScroll={event => {
          const area = event.currentTarget;
          nearBottom.current = area.scrollHeight - area.clientHeight - area.scrollTop < 80;
          setAway(!nearBottom.current);
        }}>
        <div className="tb-timeline tc-fed-lane" aria-label="Relayed messages">
          {readError ? <div className="tc-fed-empty">
            <Notice tone="bad">{readError}</Notice>
            <Button tone="quiet" onClick={refresh}>Try again</Button>
          </div> : messages === null ? <p className="tc-fed-empty tb-muted" role="status">Reading relayed messages…</p>
            : !messages.length ? <div className="tc-fed-empty">
              <Icon name="hash" size={22} />
              <strong>#{channel.name}</strong>
              <p>No relayed messages in this channel yet.</p>
            </div> : null}
          {messages?.map((entry, index) => {
            const row = entry.row;
            const date = messageDate(row.created_at);
            const prev = messageDate(messages[index - 1]?.row.created_at);
            const remote = entry.side === 'remote' ? entry.row : null;
            const outgoing = entry.side === 'local' ? entry.row : null;
            const name = remote ? remote.author_display_name || remote.author_username || 'Remote member' : 'You';
            const removed = row.deleted || outgoing?.state === 'removed';
            const status = outgoing ? statusLabel(outgoing) : null;
            const alert = outgoing?.state === 'refused' || outgoing?.delivery_state === 'failed';
            const canReply = !!remote?.origin_message_id && canWrite && !removed;
            const canManage = !!outgoing && !removed;
            return <Fragment key={entry.side + ':' + row.id}>
              {date && date.toDateString() !== prev?.toDateString() ? <div className="tb-daysep">
                <DateLabel value={date.toISOString()} />
              </div> : null}
              <article className={'tb-msg tc-fed-row' + (removed ? ' tc-fed-row--removed' : '')}>
                <span className="tb-msg-face" aria-hidden="true"><span className="tb-msg-avatar tb-msg-avatar--fallback">
                  {remote ? Array.from(name)[0]?.toUpperCase() : <Icon name="user" size={16} />}
                </span></span>
                <div className="tb-msg-main">
                  <div className="tb-msg-head"><strong className="tb-msg-author">{name}</strong>
                    <RelayTime date={date} />
                    {row.edited_at && !removed ? <small className="tc-fed-edited">Edited</small> : null}
                  </div>
                  {!removed ? replyLabel(row.thread_root_id) : null}
                  <p className="tb-msg-text">{removed
                    ? (remote || outgoing?.state === 'removed' ? 'Message removed by the origin.' : 'Message removed.')
                    : row.content || (remote ? 'No text content.' : '')}</p>
                  {status ? <p className={'tc-fed-receipt' + (alert ? ' tc-fed-receipt--alert' : '')} role="status">
                    <Icon name={alert ? 'info' : 'clock'} size={13} />
                    <span>{status}{outgoing?.state === 'refused' && outgoing.reason ? ' · ' + outgoing.reason : ''}</span>
                  </p> : null}
                </div>
                {canReply || canManage ? <div className="tc-fed-actions">
                  {canReply ? <ContextAction icon="reply" label="Reply" disabled={writing || !!editing}
                    onClick={() => { setReply({ id: remote!.origin_message_id!, title: name }); setFocus(value => value + 1); }} /> : null}
                  {canManage && canWrite ? <ContextAction icon="edit" label="Edit message" disabled={writing}
                    onClick={() => { setEditing(outgoing); setEditDraft(outgoing.content || ''); }} /> : null}
                  {canManage ? <ContextAction icon="trash" label="Remove message" disabled={writing}
                    onClick={() => setDeleting(outgoing)} /> : null}
                </div> : null}
              </article>
            </Fragment>;
          })}
        </div>
      </div>
      {away && messages?.length ? <Button className="tb-jump-latest tc-fed-jump" tone="quiet" onClick={jumpToLatest}>Jump to latest</Button> : null}
    </div>
    {failure || notice ? <div className="tc-fed-status">{failure ? <Notice tone="bad">{failure}</Notice> : <p role="status">{notice}</p>}</div> : null}
    {canWrite ? <MessageComposer label={'Message #' + channel.name} value={editing ? editDraft : draft}
      editing={!!editing} busy={writing} focusRequest={focus} maxLength={MESSAGE_LIMIT} onSend={send}
      onChange={editing ? setEditDraft : setDraft} onCancel={() => { setEditing(null); setEditDraft(''); }}
      before={!editing && reply ? <div className="tb-editing"><span>Replying to {reply.title}</span>
        <Button tone="quiet" disabled={writing} onClick={() => setReply(null)}>Cancel reply</Button></div> : null} />
      : <p className="tb-composer tc-fed-readonly tb-muted" role="status">{readError ? 'Posting is unavailable while the channel cannot be read.' : messages === null ? 'Checking the relayed channel…' : 'The origin has made this channel read-only here.'}</p>}
    <Dialog open={!!deleting} title="Remove outgoing message?" description="This removes the local record and queues a removal for the origin. Remote removal is not immediate."
      onClose={() => { if (!writing) setDeleting(null); }} actions={<>
        <Button tone="quiet" disabled={writing} onClick={() => setDeleting(null)}>Cancel</Button>
        <Button tone="danger" disabled={writing} onClick={remove}>Remove outgoing message</Button>
      </>} />
  </section>;
}
