import { useState, type FormEvent } from 'react';
import { ContinuumApi as Continuum, type FederatedPlace, type OutgoingRelay } from '../../platform/developerApi';
import { Button, Card, Notice } from '../../ui/primitives';
import { Dialog } from '../../ui/overlays';
import { DateLabel, LoadState, readable, useRead } from '../../screens/PageDirectory';

const MESSAGE_LIMIT = 2000;
const statusLabel = (state: string) => {
  if (state === 'accepted') return 'Accepted by the origin';
  if (state === 'refused') return 'Refused by the origin';
  if (state === 'removed') return 'Removed by the origin';
  if (state === 'pending') return 'Awaiting the origin’s decision';
  return state || 'No decision reported';
};

type Reply = {id: string; title: string};
const threadKey = (place: FederatedPlace) => [place.originInstanceId, place.originCommunityId];

export function FederatedConversation({place}: {place: FederatedPlace}) {
  const history = useRead(signal => Continuum.messages(place, signal), threadKey(place));
  const outgoing = useRead(signal => Continuum.outgoing(place, signal), threadKey(place));
  const channels = place.channels || [];
  const [picked, setPicked] = useState('');
  const [drafts, setDrafts] = useState(() => new Map<string, string>());
  const [reply, setReply] = useState<Reply | null>(null);
  const [editing, setEditing] = useState<OutgoingRelay | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [deleting, setDeleting] = useState<OutgoingRelay | null>(null);
  const [pending, setPending] = useState('');
  const [failure, setFailure] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const channel = channels.find(item => item.id === picked) || channels.find(item => item.canPost === true) || channels[0];
  const draft = channel ? drafts.get(channel.id) || '' : '';
  const joined = place.relationship === 'joined';
  const canWrite = joined && channel?.canPost === true;
  const incomingRows = history.data?.filter(row => !channel || row.origin_channel_id === channel.id) || [];
  const outgoingRows = outgoing.data?.filter(row => !channel || row.origin_channel_id === channel.id) || [];

  async function perform(task: string, operation: () => Promise<void>) {
    if (pending) return;
    setPending(task); setFailure(null); setNotice(null);
    try {await operation();}
    catch (error) {setFailure(readable(error));}
    finally {setPending('');}
  }

  function post(event: FormEvent) {
    event.preventDefault();
    const content = draft.trim();
    if (!channel || !canWrite || !content || content.length > MESSAGE_LIMIT) return;
    void perform('send', async () => {
      const row = await Continuum.post(place, channel.id, content, reply?.id);
      setDrafts(current => new Map(current).set(channel.id, '')); setReply(null);
      setNotice(row.published === false
        ? 'Saved on this instance. It has not been published to the origin yet.'
        : 'Submitted from this instance. Check the outbox for the origin’s decision.');
      outgoing.retry();
    });
  }

  function saveEdit(event: FormEvent) {
    event.preventDefault();
    const content = editDraft.trim();
    if (!editing || !content || content.length > MESSAGE_LIMIT) return;
    void perform('edit', async () => {
      await Continuum.editOutgoing(editing.id, content);
      setEditing(null); setEditDraft(''); setNotice('Edit saved on this instance.');
      outgoing.retry();
    });
  }

  function remove() {
    if (!deleting) return;
    void perform('delete', async () => {
      await Continuum.deleteOutgoing(deleting.id);
      if (editing?.id === deleting.id) {setEditing(null); setEditDraft('');}
      if (reply?.id === deleting.id) setReply(null);
      setDeleting(null); setNotice('Removed from your outbox on this instance.');
      outgoing.retry();
    });
  }

  return <section className="tp-stack" aria-label="Federated conversation">
    <Card title={'Relayed history · ' + place.name} footer={<Button tone="quiet" onClick={history.retry}>Refresh history</Button>}>
      <p className="tp-description">This is a local copy. The origin instance controls membership and permissions.</p>
      {channel ? <label className="tp-field">Remote channel<select className="ui-input" value={channel.id} disabled={!!pending}
        onChange={event => {setPicked(event.target.value); setReply(null); setEditing(null); setEditDraft(''); setFailure(null); setNotice(null);}}>
        {channels.map(item => <option key={item.id} value={item.id}>{item.name}{item.canPost === true ? '' : ' (read-only)'}</option>)}
      </select></label> : null}
      <LoadState {...history} empty={history.data && !incomingRows.length ? 'No relayed messages are available in this channel.' : undefined} />
      {incomingRows.map(row => <article key={row.id} className="td-row">
        <div><strong>{row.author_display_name || row.author_username || 'Remote member'}</strong>
          <p className="td-relay-text">{row.deleted ? 'Message removed by its origin.' : row.content || 'No text content.'}</p>
          <DateLabel value={row.created_at} />
        </div>
        {canWrite && !row.deleted && row.origin_message_id ? <Button tone="quiet" disabled={!!pending}
          onClick={() => setReply({id: row.origin_message_id!, title: row.author_display_name || row.author_username || 'remote message'})}>Reply</Button> : null}
      </article>)}
    </Card>
    {failure ? <Notice tone="bad">{failure}</Notice> : null}
    {notice ? <p role="status">{notice}</p> : null}
    <Card title="Send a federated message">
      {canWrite ? <form className="tp-stack" onSubmit={post}>
        <p className="tp-description">This message may leave this instance and be stored by the remote community. Do not send sensitive information.</p>
        {reply ? <div className="tp-actions"><span>Replying to {reply.title}</span><Button tone="quiet" disabled={!!pending} onClick={() => setReply(null)}>Cancel reply</Button></div> : null}
        <label className="tp-field">Message for {channel!.name}<textarea className="ui-input" value={draft} required maxLength={MESSAGE_LIMIT}
          onChange={event => setDrafts(current => new Map(current).set(channel!.id, event.target.value))} disabled={!!pending} /></label>
        <Button type="submit" disabled={!!pending || !draft.trim()}>{pending === 'send' ? 'Submitting…' : 'Send to remote community'}</Button>
      </form> : <p className="tp-description">This channel is read-only here, or has not been opened to federated posts.</p>}
    </Card>
    <Card title="Your federated outbox" footer={<Button tone="quiet" onClick={outgoing.retry}>Refresh delivery status</Button>}>
      <p className="tp-description">These messages are stored on this instance. A submission does not mean the origin has accepted it.</p>
      <LoadState {...outgoing} empty={outgoing.data && !outgoingRows.length ? 'You have no outgoing messages in this channel.' : undefined} />
      {outgoingRows.map(row => <article key={row.id} className="td-row">
        <div>
          <strong>{statusLabel(row.state)}</strong><p className="td-relay-text">{row.deleted ? 'No longer available.' : row.content || ''}</p>
          {row.reason ? <p className="tp-description">{row.reason}</p> : null}<DateLabel value={row.created_at} />
        </div>
        {!row.deleted && row.state !== 'removed' ? <div className="tp-actions">
          {canWrite ? <Button tone="quiet" disabled={!!pending} onClick={() => {setEditDraft(row.content || ''); setEditing(row);}}>Edit message</Button> : null}
          <Button tone="danger" disabled={!!pending} onClick={() => setDeleting(row)}>Remove message</Button>
        </div> : null}
      </article>)}
      {editing ? <form className="tp-stack" onSubmit={saveEdit}>
        <label className="tp-field">Edit outgoing message<textarea className="ui-input" value={editDraft} maxLength={MESSAGE_LIMIT} required
          disabled={!!pending} onChange={event => setEditDraft(event.target.value)} /></label>
        <div className="tp-actions"><Button type="submit" disabled={!!pending || !editDraft.trim()}>Save outgoing edit</Button>
          <Button tone="quiet" disabled={!!pending} onClick={() => {setEditing(null); setEditDraft('');}}>Cancel edit</Button></div>
      </form> : null}
    </Card>
    <Dialog open={!!deleting} title="Remove outgoing message?" description="This removes the local record and queues a removal for the origin. Remote removal is not immediate."
      onClose={() => {if (!pending) setDeleting(null);}} actions={<>
        <Button tone="quiet" disabled={!!pending} onClick={() => setDeleting(null)}>Cancel</Button>
        <Button tone="danger" disabled={!!pending} onClick={remove}>Remove outgoing message</Button>
      </>} />
  </section>;
}
