import { useEffect, useRef, useState } from 'react';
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
  const history = useRef<HTMLDivElement>(null);
  const nearBottom = useRef(true);
  const writeLock = useRef(false);
  const canWrite = place.relationship === 'joined' && channel.canPost === true && messages !== null && !readError;
  const refresh = () => setRevision(value => value + 1);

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
        nearBottom.current = true;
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
    return <p className="tp-meta">{name ? 'In reply to ' + name : 'Reply to an earlier message'}</p>;
  }

  return <section className="tb-conversation tc-fed-workspace" aria-label="Federated conversation">
    <StageToolbar><header className="tb-convo-head">
      <div className="tb-convo-key"><span className="tb-convo-mark"><Icon name="hash" size={18} /></span>
        <div className="tb-convo-identity"><h1 className="tb-convo-title">{channel.name}</h1>
          <p className="tb-convo-sub">{place.name} · Federated{place.originName ? ' · ' + place.originName : ''}</p>
        </div></div>
      <div className="tb-convo-actions"><ContextAction icon="refresh" label="Refresh relayed messages" onClick={refresh} /></div>
    </header></StageToolbar>
    <div className="tb-convo-scroll tc-fed-history" ref={history} onScroll={event => {
      const area = event.currentTarget;
      nearBottom.current = area.scrollHeight - area.clientHeight - area.scrollTop < 80;
    }}>
      <p className="tc-fed-origin">The origin controls this channel. Messages you send can be stored on another instance.</p>
      {readError ? <Notice tone="bad">{readError}</Notice> : messages === null ? <p className="tb-muted" role="status">Reading relayed messages…</p>
        : !messages.length ? <p className="tb-muted">No relayed messages in this channel yet.</p> : null}
      <div className="tb-timeline">{messages?.map(entry => {
        if (entry.side === 'remote') {
          const row = entry.row;
          const name = row.author_display_name || row.author_username || 'Remote member';
          return <article className="tc-fed-row" key={'remote:' + row.id}>
            <span className="tb-member-face tb-member-face--fallback" aria-hidden="true">{Array.from(name)[0]?.toUpperCase()}</span>
            <div><strong>{name}</strong> <span className="tp-meta"><DateLabel value={row.created_at} /></span>
              {!row.deleted ? replyLabel(row.thread_root_id) : null}
              <p className="tb-msg-text">{row.deleted ? 'Message removed by the origin.' : row.content || 'No text content.'}</p>
              {row.edited_at && !row.deleted ? <small className="tp-meta">Edited</small> : null}
            </div>
            {canWrite && !row.deleted && row.origin_message_id ? <Button tone="quiet" disabled={writing || !!editing}
              onClick={() => { setReply({ id: row.origin_message_id!, title: name }); setFocus(value => value + 1); }}>Reply</Button> : null}
          </article>;
        }
        const row = entry.row;
        const status = statusLabel(row);
        return <article className="tc-fed-row" key={'local:' + row.id}>
          <span className="tb-member-face tb-member-face--fallback" aria-hidden="true"><Icon name="user" size={15} /></span>
          <div><strong>You</strong> <span className="tp-meta"><DateLabel value={row.created_at} /></span>
            {!row.deleted ? replyLabel(row.thread_root_id) : null}
            <p className="tb-msg-text">{row.deleted ? 'Message removed.' : row.content || ''}</p>
            {row.edited_at && !row.deleted ? <small className="tp-meta">Edited</small> : null}
            {status ? <p className="tp-meta" role="status">{status}{row.state === 'refused' && row.reason ? ' · ' + row.reason : ''}</p> : null}
          </div>
          {!row.deleted && row.state !== 'removed' ? <div className="tp-actions">
            {canWrite ? <Button tone="quiet" disabled={writing} onClick={() => { setEditing(row); setEditDraft(row.content || ''); }}>Edit message</Button> : null}
            <Button tone="quiet" disabled={writing} onClick={() => setDeleting(row)}>Remove message</Button>
          </div> : null}
        </article>;
      })}</div>
    </div>
    {failure || notice ? <div className="tc-fed-status">{failure ? <Notice tone="bad">{failure}</Notice> : <p role="status">{notice}</p>}</div> : null}
    {canWrite ? <MessageComposer label={'Message #' + channel.name} value={editing ? editDraft : draft}
      editing={!!editing} busy={writing} focusRequest={focus} maxLength={MESSAGE_LIMIT} onSend={send}
      onChange={editing ? setEditDraft : setDraft} onCancel={() => { setEditing(null); setEditDraft(''); }}
      before={!editing && reply ? <div className="tb-editing"><span>Replying to {reply.title}</span>
        <Button tone="quiet" disabled={writing} onClick={() => setReply(null)}>Cancel reply</Button></div> : null} />
      : <p className="tb-composer tb-muted" role="status">{readError ? 'Posting is unavailable while the channel cannot be read.' : messages === null ? 'Checking the relayed channel…' : 'The origin has made this channel read-only here.'}</p>}
    <Dialog open={!!deleting} title="Remove outgoing message?" description="This removes the local record and queues a removal for the origin. Remote removal is not immediate."
      onClose={() => { if (!writing) setDeleting(null); }} actions={<>
        <Button tone="quiet" disabled={writing} onClick={() => setDeleting(null)}>Cancel</Button>
        <Button tone="danger" disabled={writing} onClick={remove}>Remove outgoing message</Button>
      </>} />
  </section>;
}
