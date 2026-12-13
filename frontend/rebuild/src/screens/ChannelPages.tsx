import { useState, type FormEvent } from 'react';
import { OverrideEditor } from '../features/community/OverrideEditor';
import { hasGrant, movedIds } from '../features/community/RoleEditor';
import { CommunityAdminApi } from '../platform/communityAdminApi';
import { Dialog } from '../ui/overlays';
import { Api, type ChannelRow } from '../platform/api';
import { loadChannels } from '../platform/channels';
import { encrypted } from '../platform/legacy';
import { PagesApi, communityRoute, type CategoryRow, type ChannelEdit } from '../platform/pagesApi';
import { messageRow } from '../features/messages/rows';
import { Link } from '../ui/Link';
import { Button, Card, Notice } from '../ui/primitives';
import { CommunityLinks } from './CommunityPages';
import { DateLabel, LoadState, Page, PageLink, readable, useRead } from './PageDirectory';

const channelTypes = [
  ['text', 'Text'], ['voice', 'Voice'], ['forum', 'Forum'], ['stage', 'Stage'],
] as const;

export function CommunityChannels({ serverId }: { serverId: string }) {
  const tree = useRead(() => loadChannels(serverId, true), [serverId]);
  const community = useRead((signal) => PagesApi.community(serverId, signal), [serverId]);
  const canEdit = hasGrant(community.data, 'MANAGE_CHANNELS');
  const categories = (tree.data?.categories || []) as CategoryRow[];
  const [editing, setEditing] = useState<ChannelRow | null>(null);
  const [creating, setCreating] = useState(false);
  const [overrides, setOverrides] = useState<ChannelRow | null>(null);
  const [deleting, setDeleting] = useState<ChannelRow | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; message: string } | null>(null);
  async function mutate(work: () => Promise<unknown>, message: string) {
    if (busy) return;
    setBusy(true); setFeedback(null);
    try {
      await work();
      setFeedback({ ok: true, message }); setDeleting(null); setEditing(null); setCreating(false); tree.retry();
    } catch (error) { setFeedback({ ok: false, message: readable(error) }); }
    finally { setBusy(false); }
  }
  return <Page group="Community" title="Channels" summary="Find a channel, or manage its name, topic and category."
    actions={canEdit ? <Button onClick={() => { setEditing(null); setCreating(true); }}>New channel</Button> : null}>
    <CommunityLinks serverId={serverId} selected="/channels" showManage={hasGrant(community.data, 'MANAGE_SERVER')} />
    {overrides ? <OverrideEditor key={overrides.id} server={serverId} kind="channels" item={overrides} close={() => setOverrides(null)} /> : null}
    {deleting ? <Dialog open title={'Delete channel: ' + deleting.name} onClose={() => { if (!busy) setDeleting(null); }}>
      <div className="tp-stack">
        <Notice>The channel and its messages will be removed. This cannot be undone.</Notice>
        {feedback && !feedback.ok ? <Notice tone="bad">{feedback.message}</Notice> : null}
        <div className="tp-actions"><Button tone="quiet" disabled={busy} onClick={() => setDeleting(null)}>Cancel</Button>
          <Button tone="danger" disabled={busy} onClick={() => void mutate(
            () => CommunityAdminApi.deleteResource(serverId, 'channels', deleting.id), 'Channel deleted.',
          )}>Confirm delete channel</Button></div>
      </div>
    </Dialog> : null}
    {feedback && !deleting ? <Notice tone={feedback.ok ? 'good' : 'bad'}>{feedback.message}</Notice> : null}
    <LoadState waiting={community.waiting || tree.waiting} error={community.error || tree.error}
      retry={() => { community.retry(); tree.retry(); }} />
    {canEdit && (creating || editing) ? <Card title={editing ? 'Edit #' + editing.name : 'Create channel'}>
      <ChannelForm key={editing?.id || 'new'} entry={editing} categories={categories}
        cancel={() => { setEditing(null); setCreating(false); }}
        submit={async (entry) => {
          await PagesApi.saveChannel(serverId, editing?.id || null, entry);
          setEditing(null);
          setCreating(false);
          tree.retry();
        }} />
    </Card> : null}
    {tree.data ? <Card title="Channel list">
      <LoadState empty={tree.data.channels?.length ? undefined : 'There are no channels to show.'} />
      {tree.data.channels?.length ? <ul className="tp-result-list">
        {tree.data.channels.map((channel, index, list) => <li className="tp-result" key={channel.id}>
          <div className="tp-result-body">
            <Link to={communityRoute(serverId, channel.id)} className="tb-list-link"><strong>{channel.name}</strong></Link>
            <p className="tp-meta">{(channel.type || 'text').replaceAll('_', ' ')}
              {channel.category_id ? ' · ' + (categories.find((row) => row.id === channel.category_id)?.name || 'Category') : ''}</p>
            {channel.topic ? <p className="tp-description">{channel.topic}</p> : null}
          </div>
          {canEdit ? <div className="tp-actions">
            <Button tone="quiet" disabled={busy} onClick={() => { setEditing(channel); setCreating(false); }}>Edit</Button>
            <Button tone="quiet" disabled={busy} onClick={() => setOverrides(channel)}>Permissions</Button>
            <Button tone="quiet" disabled={busy} onClick={() => void mutate(
              () => CommunityAdminApi.duplicateChannel(serverId, channel.id), 'Channel settings copied. Messages were not copied.',
            )}>Duplicate</Button>
            {list.length > 1 ? <>
              <Button tone="quiet" disabled={busy} onClick={() => { setFeedback(null); setDeleting(channel); }}>Delete</Button>
              <Button tone="quiet" disabled={busy || index === 0} onClick={() => void mutate(
                () => CommunityAdminApi.reorderChannels(serverId, movedIds(list, channel.id, -1)), 'Order saved.',
              )} aria-label={'Move ' + channel.name + ' up'}>Up</Button>
              <Button tone="quiet" disabled={busy || index === list.length - 1} onClick={() => void mutate(
                () => CommunityAdminApi.reorderChannels(serverId, movedIds(list, channel.id, 1)), 'Order saved.',
              )} aria-label={'Move ' + channel.name + ' down'}>Down</Button>
            </> : null}
          </div> : null}
        </li>)}
      </ul> : null}
    </Card> : null}
  </Page>;
}

function ChannelForm({ entry, categories, submit, cancel }: {
  entry: ChannelRow | null; categories: CategoryRow[];
  submit: (entry: ChannelEdit) => Promise<void>; cancel: () => void;
}) {
  const [name, setName] = useState(entry?.name || '');
  const [topic, setTopic] = useState(entry?.topic || '');
  const [kind, setKind] = useState(entry?.type || 'text');
  const [category, setCategory] = useState(entry?.category_id || '');
  const [slow, setSlow] = useState(String(entry?.slow_mode ?? 0));
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function save(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setProblem(null);
    try { await submit({ name: name.trim(), topic: topic.trim(), categoryId: category || null, type: kind === entry?.type && !channelTypes.some(([id]) => id === kind) ? undefined : kind, slowMode: Number(slow) }); }
    catch (error) { setProblem(readable(error)); }
    finally { setBusy(false); }
  }
  return <form className="tp-stack" onSubmit={(event) => void save(event)}>
    <div className="tp-form-row">
      <label className="tp-field">Channel name<input className="ui-input" value={name} onChange={(event) => setName(event.currentTarget.value)}
        required maxLength={70} /></label>
      <label className="tp-field">Channel type<select className="ui-input" value={kind} onChange={(event) => setKind(event.currentTarget.value)}>
        {!channelTypes.some(([id]) => id === kind) ? <option value={kind}>{kind}</option> : null}
        {channelTypes.map(([id, label]) => <option value={id} key={id}>{label}</option>)}
      </select></label>
    </div>
    <label className="tp-field">Topic<textarea className="ui-input" rows={3} value={topic}
      onChange={(event) => setTopic(event.currentTarget.value)} maxLength={200} /></label>
    <label className="tp-field">Category<select className="ui-input" value={category} onChange={(event) => setCategory(event.currentTarget.value)}>
      <option value="">No category</option>
      {categories.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
    </select></label>
    <label className="tp-field">Slow mode (seconds, 0 to turn off)
      <input className="ui-input" type="number" step={1} min={0} max={3600} required value={slow}
        onChange={(event) => setSlow(event.currentTarget.value)} />
    </label>
    {problem ? <Notice tone="bad">{problem}</Notice> : null}
    <div className="tp-actions"><Button tone="quiet" onClick={cancel} disabled={busy}>Cancel</Button>
      <Button type="submit" disabled={busy || !name.trim()}>{busy ? 'Saving…' : entry ? 'Save changes' : 'Create channel'}</Button></div>
  </form>;
}

export function PinnedMessages({ serverId, channelId }: { serverId: string; channelId: string }) {
  const result = useRead(async () => {
    const rows = await Api.listPins(serverId, channelId);
    return (await encrypted.readRows(rows, channelId)).map(messageRow);
  }, [serverId, channelId]);
  return <Page group="Channel" title="Pinned messages" summary="Messages this channel keeps close at hand."
    actions={<PageLink to={communityRoute(serverId, channelId)}>Back to channel</PageLink>}>
    <Card>
      <LoadState error={result.error} waiting={result.waiting} retry={result.retry}
        empty={result.data?.length === 0 ? 'Nothing is pinned yet.' : undefined} />
      {result.data?.length ? <ul className="tp-result-list">{result.data.map((row) => <li className="tp-result" key={row.id}>
        <div className="tp-result-body">
          <div className="tp-result-header"><strong>{row.authorName || 'Member'}</strong><DateLabel value={row.createdAt} /></div>
          <p className="tp-description">{row.unreadable ? 'This encrypted message can’t be opened on this device.'
            : row.content || 'Attachment or message without text'}</p>
        </div>
      </li>)}</ul> : null}
    </Card>
  </Page>;
}
