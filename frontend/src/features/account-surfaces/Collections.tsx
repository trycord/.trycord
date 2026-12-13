import { useCallback, useState, type FormEvent } from 'react';
import { Api, type ServerSummary } from '../../platform/api';
import { navigate } from '../../platform/router';
import { Link } from '../../ui/Link';
import { Dialog } from '../../ui/overlays';
import { Button, Notice, TextField } from '../../ui/primitives';
import { CollectionApi, safeSavedLink, type Collection, type CollectionItem, type CollectionVisibility } from './api';
import { ConfirmRemoval, LoadFailure, SurfaceHeader, displayDate, errorText, useResource } from './shared';
import './account-surfaces.css';

export const collectionPath = (id: string) => '/collections/' + encodeURIComponent(id);

function VisibilityField({ value, onChange }: { value: CollectionVisibility; onChange: (value: CollectionVisibility) => void }) {
  return <label className="ui-field">
    <span className="ui-field-label">Visibility</span>
    <select className="ui-input" value={value} onChange={(event) => onChange(event.target.value as CollectionVisibility)}>
      <option value="private">Private</option><option value="community">Shared with the community</option>
    </select>
    <span className="ui-field-note">{value === 'private'
      ? 'Only you can open this collection.'
      : 'Members can see the names and links in this list. It does not grant access to the original messages or files.'}</span>
  </label>;
}

function CollectionEditor({ entry, onClose, onDone }: {
  entry?: Collection; onClose: () => void; onDone: (collection: Collection) => void;
}) {
  const members = useResource<ServerSummary[]>(useCallback(() => entry ? Promise.resolve([]) : Api.servers(), [entry]));
  const [server, setServer] = useState('');
  const [name, setName] = useState(entry?.name ?? '');
  const [visibility, setVisibility] = useState<CollectionVisibility>(entry?.visibility ?? 'private');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const serverId = server || members.value?.[0]?.id || '';
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !name.trim() || (!entry && !serverId)) return;
    setBusy(true);
    setError(null);
    try {
      const draft = { name: name.trim(), visibility };
      onDone(entry ? await CollectionApi.update(entry.id, draft) : await CollectionApi.create({ ...draft, serverId }));
    } catch (failure) { setError(errorText(failure)); }
    finally { setBusy(false); }
  }
  const close = useCallback(() => { if (!busy) onClose(); }, [busy, onClose]);
  return <Dialog open title={entry ? 'Edit collection' : 'New collection'} onClose={close}>
    <form className="tb-account-stack" onSubmit={(event) => void submit(event)} aria-busy={busy}>
      {!entry ? members.pending ? <Notice>Loading your communities…</Notice>
        : members.error ? <LoadFailure error={members.error} onRetry={members.reload} />
        : members.value?.length ? <label className="ui-field"><span className="ui-field-label">Community</span>
          <select className="ui-input" value={serverId} onChange={(event) => setServer(event.target.value)}>
            {members.value.map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}
          </select></label>
        : <Notice>Join a community before creating a collection.</Notice> : null}
      <TextField label="Collection name" value={name} onChange={(event) => setName(event.target.value)} maxLength={128} required />
      <VisibilityField value={visibility} onChange={setVisibility} />
      {error ? <Notice tone="bad">{error}</Notice> : null}
      <div className="tb-account-actions tb-account-actions--end">
        <Button tone="quiet" onClick={onClose} disabled={busy}>Cancel</Button>
        <Button type="submit" disabled={busy || !name.trim() || (!entry && !serverId)}>
          {busy ? 'Saving…' : entry ? 'Save changes' : 'Create collection'}</Button>
      </div>
    </form>
  </Dialog>;
}

function AddSavedLink({ collection, onClose, onDone }: { collection: Collection; onClose: () => void; onDone: () => void }) {
  const [url, setUrl] = useState('');
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const link = safeSavedLink(url.trim());
    if (!link || link.length > 512) { setError('Use an HTTP or HTTPS address up to 512 characters, without credentials.'); return; }
    setBusy(true);
    setError(null);
    try { await CollectionApi.addLink(collection.id, link, title.trim() || null); onDone(); }
    catch (failure) { setError(errorText(failure)); }
    finally { setBusy(false); }
  }
  const close = useCallback(() => { if (!busy) onClose(); }, [busy, onClose]);
  return <Dialog open title="Save a link" onClose={close}>
    <form className="tb-account-stack" onSubmit={(event) => void submit(event)} aria-busy={busy}>
      <TextField label="Link address" type="url" required maxLength={512} value={url} onChange={(event) => setUrl(event.target.value)} />
      <TextField label="Title (optional)" maxLength={255} value={title} onChange={(event) => setTitle(event.target.value)} />
      {collection.visibility === 'community' ? <Notice>Members of {collection.serverName} can see this link.</Notice> : null}
      {error ? <Notice tone="bad">{error}</Notice> : null}
      <div className="tb-account-actions tb-account-actions--end"><Button tone="quiet" onClick={onClose} disabled={busy}>Cancel</Button>
        <Button type="submit" disabled={busy || !url.trim()}>{busy ? 'Saving…' : 'Save link'}</Button></div>
    </form>
  </Dialog>;
}

function itemTitle(item: CollectionItem) {
  return item.title || (item.itemType === 'link' ? item.itemRef : null) ||
    (item.itemType === 'file' ? 'Saved file' : 'Saved message');
}

function CollectionContents({ id, userId, onChanged }: { id: string; userId: string; onChanged: () => void }) {
  const loader = useCallback((signal: AbortSignal) => CollectionApi.get(id, signal), [id]);
  const details = useResource(loader);
  const [dialog, setDialog] = useState<'edit' | 'delete' | 'link' | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (details.pending) return <Notice>Loading this collection…</Notice>;
  if (details.error) return <LoadFailure error={details.error} onRetry={details.reload} />;
  const entry = details.value;
  if (!entry || entry.id !== id) return <LoadFailure error={new Error('This collection could not be opened.')} onRetry={details.reload} />;
  const mine = entry.ownerId === userId;
  const items = entry.items ?? [];
  function reload() { setDialog(null); onChanged(); details.reload(); }
  async function remove(item: CollectionItem) {
    if (busy) return;
    setBusy(item.id);
    setError(null);
    try { await CollectionApi.removeItem(id, item.id); reload(); }
    catch (failure) { setError(errorText(failure)); }
    finally { setBusy(null); }
  }
  return <section className="tb-account-stack tb-collection-detail" aria-label="Collection contents">
    <header className="tb-account-detail-heading">
      <div><h2>{entry.name}</h2><p className="tb-muted">{entry.serverName}</p></div>
      <span className="tb-account-chip">{entry.visibility === 'community' ? 'Shared' : 'Private'}</span>
      {mine ? <div className="tb-account-actions">
        <Button onClick={() => setDialog('link')}>Save a link</Button>
        <Button tone="quiet" onClick={() => setDialog('edit')}>Edit collection</Button>
        <Button tone="danger" onClick={() => setDialog('delete')}>Delete collection</Button>
      </div> : null}
    </header>
    {!items.length ? <div className="p9-collection-empty"><strong>No saved items yet.</strong><p>{mine ? 'Use Save a link to add your first item.' : 'New items will appear here when the owner adds them.'}</p></div> : <ul className="tb-account-list" aria-label="Saved items">
      {items.map((item) => {
        const href = item.itemType === 'link' ? safeSavedLink(item.itemRef) : null;
        const name = itemTitle(item);
        return <li className="tb-account-row" key={item.id}>
          <div className="tb-account-row-copy">
            {href ? <a href={href} target="_blank" rel="noopener noreferrer">{name}</a> : <strong>{name}</strong>}
            <p className="tb-muted">{item.itemType === 'link' ? 'Link' : item.itemType === 'file' ? 'File reference' : 'Message reference'}
              {item.createdAt ? ' · ' + displayDate(item.createdAt) : ''}</p>
          </div>
          {mine ? <Button tone="quiet" disabled={busy !== null} aria-label={'Remove ' + name} onClick={() => void remove(item)}>
            {busy === item.id ? 'Removing…' : 'Remove'}</Button> : null}
        </li>;
      })}
    </ul>}
    {error ? <Notice tone="bad">{error}</Notice> : null}
    {dialog === 'edit' ? <CollectionEditor entry={entry} onClose={() => setDialog(null)} onDone={reload} /> : null}
    {dialog === 'link' ? <AddSavedLink collection={entry} onClose={() => setDialog(null)} onDone={reload} /> : null}
    {dialog === 'delete' ? <ConfirmRemoval title="Delete collection?" description="Its saved references will be removed. The original items will not change."
      remove={() => CollectionApi.remove(id)} onClose={() => setDialog(null)}
      onDone={() => { onChanged(); navigate('/collections'); }} /> : null}
  </section>;
}

export function Collections({ userId, collectionId }: { userId: string; collectionId?: string }) {
  const collections = useResource(CollectionApi.list);
  const [creating, setCreating] = useState(false);
  return <div className="tb-page tb-account-surface">
    <SurfaceHeader kicker="Personal" title="Collections"
      lede="Keep a private list, or share references with members of a community."
      actions={collections.value ? <Button onClick={() => setCreating(true)}>New collection</Button> : undefined} />
    <div className={'tb-collection-grid p9-collection-grid' + (collectionId ? ' p9-collection-grid--detail' : '')}>
      <section className="p9-collection-list" aria-label="Your collections and shared collections">
        <h2>Collections list</h2>
        {collections.pending ? <Notice>Loading collections…</Notice>
          : collections.error ? <LoadFailure error={collections.error} onRetry={collections.reload} />
          : !collections.value?.length ? <Notice>No collections yet. Create one to start saving links.</Notice>
          : <ul className="tb-account-list">{collections.value.map((entry) => <li key={entry.id}>
            <Link to={collectionPath(entry.id)} className="tb-account-row tb-collection-choice" aria-current={entry.id === collectionId ? 'page' : undefined}>
              <span className="tb-account-row-copy"><strong>{entry.name}</strong>
                <span className="tb-muted">{entry.serverName} · {entry.visibility === 'community' ? 'Shared' : 'Private'}</span></span>
              <span className="tb-account-chip">{entry.itemCount ?? 0}<span className="p9-collection-item-unit"> {(entry.itemCount ?? 0) === 1 ? 'item' : 'items'}</span></span>
            </Link>
          </li>)}</ul>}
      </section>
      <div className="p9-collection-stage">
        {collectionId ? <><Link className="p9-collection-back" to="/collections">Back to collections</Link>
          <CollectionContents key={collectionId} id={collectionId} userId={userId} onChanged={collections.reload} /></>
          : collections.value?.length ? <div className="p9-collection-empty">Choose a collection to see its saved items.</div> : null}
      </div>
    </div>
    {creating ? <CollectionEditor onClose={() => setCreating(false)} onDone={(entry) => {
      setCreating(false); collections.reload(); navigate(collectionPath(entry.id));
    }} /> : null}
  </div>;
}
