import { CommunityTemplateMarket } from '../features/community/CommunityTemplateMarket';
import { useEffect, useState, type ReactNode } from 'react';
import { Api } from '../platform/api';
import { loadPlaces, places } from '../platform/places';
import { navigate } from '../platform/router';
import { useStore } from '../platform/useStore';
import { Link } from '../ui/Link';
import { Button, Card, Notice } from '../ui/primitives';
import { Icon } from '../ui/Icon';
import { PagesApi, communityRoute, notificationRoute, type SearchRow, type NotificationRow } from '../platform/pagesApi';
import { WorkspaceApi, workspaceRoute, type Space } from '../platform/workspaceApi';
import { PublicIncidentTimeline } from './IncidentConsole';
import './page-directory.css';

export function readable(error: unknown) {
  return error instanceof Error ? error.message : 'Something went wrong.';
}
export function Page({ group, title, summary, actions, children }: {
  group: string; title: string; summary: string; actions?: ReactNode; children: ReactNode;
}) {
  return <section className="tb-page tp-directory">
    <header className="tb-page-head">
      <div>
        <p className="tb-kicker">{group}</p>
        <h1 className="tb-title">{title}</h1>
        <p className="tb-lede">{summary}</p>
      </div>
      {actions ? <div className="tp-actions">{actions}</div> : null}
    </header>
    {children}
  </section>;
}
export function PageLink({ to, children }: { to: string; children: ReactNode }) {
  return <Link className="ui-button ui-button--quiet tp-link" to={to}>{children}</Link>;
}
export function DateLabel({ value }: { value?: string }) {
  const date = value ? new Date(value) : null;
  if (!date || Number.isNaN(date.valueOf())) return null;
  return <time dateTime={date.toISOString()}>{date.toLocaleDateString(undefined, {
    month: 'short', day: 'numeric', year: 'numeric',
  })}</time>;
}
export function LoadState({ error, waiting, empty, retry }: {
  error?: string | null; waiting?: string | boolean; empty?: string; retry?: () => void;
}) {
  if (error) return <div className="tp-status"><Notice tone="bad">{error}</Notice>
    {retry ? <Button tone="quiet" onClick={retry}>Try again</Button> : null}</div>;
  if (waiting) return <p className="tp-empty" role="status">{typeof waiting === 'string' ? waiting : 'Loading…'}</p>;
  return empty ? <p className="tp-empty">{empty}</p> : null;
}

type ReadState<T> = { data: T | null; error: string | null; waiting: boolean; retry: () => void };
export function useRead<T>(load: (signal: AbortSignal) => Promise<T>, dependencies: readonly unknown[]): ReadState<T> {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [waiting, setWaiting] = useState(true);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setWaiting(true);
    setError(null);
    setData(null);
    void load(controller.signal).then((value) => {
      if (!controller.signal.aborted) setData(value);
    }).catch((failure: unknown) => {
      if (!controller.signal.aborted) setError(readable(failure));
    }).finally(() => {
      if (!controller.signal.aborted) setWaiting(false);
    });
    return () => controller.abort();
  }, [...dependencies, version]);
  return { data, error, waiting, retry: () => setVersion((previous) => previous + 1) };
}

export function Discover({ signedIn }: { signedIn: boolean }) {
  const [section, setSection] = useState<'communities' | 'templates'>('communities');
  return <Page group="Public directory" title="Discover" summary="Find communities and free templates shared on this instance."
    actions={signedIn ? <PageLink to="/servers/new">Create a community</PageLink> : <PageLink to="/login">Sign in</PageLink>}>
    <div className="tp-actions" role="group" aria-label="Discover sections">
      <Button tone={section === 'communities' ? 'primary' : 'quiet'} aria-pressed={section === 'communities'}
        onClick={() => setSection('communities')}>Communities</Button>
      <Button tone={section === 'templates' ? 'primary' : 'quiet'} aria-pressed={section === 'templates'}
        onClick={() => setSection('templates')}>Template marketplace</Button>
    </div>
    {section === 'templates' ? <CommunityTemplateMarket signedIn={signedIn} /> : <DiscoverCommunities signedIn={signedIn} />}
  </Page>;
}

function DiscoverCommunities({ signedIn }: { signedIn: boolean }) {
  const [draft, setDraft] = useState('');
  const [search, setSearch] = useState({ query: '', page: 1 });
  const [joining, setJoining] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const { servers } = useStore(places);
  const result = useRead((signal) => PagesApi.discover(search.query, search.page, signal), [search.query, search.page]);
  async function join(serverId: string) {
    setJoining(serverId);
    setProblem(null);
    try {
      await PagesApi.joinPublic(serverId);
      void loadPlaces(true);
      navigate(communityRoute(serverId));
    } catch (error) { setProblem(readable(error)); }
    finally { setJoining(null); }
  }
  return <>
    <Card>
      <form className="tp-form-row" onSubmit={(event) => {
        event.preventDefault();
        setSearch({ query: draft.trim(), page: 1 });
      }}>
        <label className="tp-field">Find a community<input className="ui-input" type="search" value={draft} maxLength={100}
          onChange={(event) => setDraft(event.currentTarget.value)} placeholder="Name or topic" /></label>
        <Button type="submit">Search</Button>
      </form>
    </Card>
    {problem ? <Notice tone="bad">{problem}</Notice> : null}
    <LoadState error={result.error} waiting={result.waiting && 'Reading the public directory…'} retry={result.retry}
      empty={result.data?.items.length === 0 ? 'No public communities match that search.' : undefined} />
    {result.data?.items.length ? <div className="tp-card-grid">
      {result.data.items.map((row) => {
        const joined = servers.some((entry) => entry.id === row.id);
        return <Card key={row.id} footer={signedIn
          ? joined ? <PageLink to={communityRoute(row.id)}>Open community</PageLink> : <Button disabled={joining !== null}
            onClick={() => void join(row.id)} aria-label={'Join ' + row.name}>{joining === row.id ? 'Joining…' : 'Join'}</Button>
          : <PageLink to="/login">Sign in to join</PageLink>}>
          <div className="tp-card-title"><span className="tp-letter" aria-hidden="true">{row.name.slice(0, 1)}</span>
            <h2>{row.name}</h2></div>
          <p className="tp-description">{row.description || 'No description yet.'}</p>
          <p className="tp-meta">{row.member_count ?? 0} members · {row.channel_count ?? 0} channels</p>
        </Card>;
      })}
    </div> : null}
    {result.data && result.data.pages > 1 ? <nav className="tp-pager" aria-label="Discovery pages">
      <Button tone="quiet" disabled={search.page === 1} onClick={() => setSearch({ ...search, page: search.page - 1 })}>Previous</Button>
      <span>Page {search.page} of {result.data.pages}</span>
      <Button tone="quiet" disabled={search.page >= result.data.pages} onClick={() => setSearch({ ...search, page: search.page + 1 })}>Next</Button>
    </nav> : null}
  </>;
}

function ResultList({ rows }: { rows: SearchRow[] }) {
  return <ul className="tp-result-list">
    {rows.map((entry) => {
      const isDocument = entry.kind === 'document';
      const path = isDocument ? workspaceRoute(entry.server_id, 'documents', entry.id)
        : communityRoute(entry.server_id, entry.channel_id);
      const text = isDocument ? entry.title : entry.content;
      return <li key={(entry.kind || 'message') + entry.id} className="tp-result">
        <span className="tp-result-icon"><Icon name={isDocument ? 'file' : 'message'} size={18} /></span>
        <div className="tp-result-body">
          <div className="tp-result-header">
            <Link className="tb-list-link" to={path}>{isDocument ? text?.trim() || 'Untitled document'
              : entry.channel_name ? '#' + entry.channel_name : entry.server_name || 'Community'}</Link>
            <DateLabel value={isDocument ? entry.updated_at : entry.created_at} />
          </div>
          {!isDocument ? <p className="tp-description">{text?.trim() || 'Attachment or message without text'}</p> : null}
          {isDocument ? <p className="tp-meta">{entry.server_name || 'Community'} · Workspace document</p>
            : entry.author_display || entry.author_name ? <p className="tp-meta">{entry.author_display || entry.author_name}</p> : null}
        </div>
      </li>;
    })}
  </ul>;
}

export function visibleSearchRows(rows: SearchRow[], spacesByServer: ReadonlyMap<string, readonly Space[]>) {
  return rows.filter((entry) => entry.kind !== 'document' || !entry.space_id
    || spacesByServer.get(entry.server_id)?.some((space) => space.id === entry.space_id));
}
async function searchWithSpaceAccess(q: string, scope: string, signal: AbortSignal) {
  const rows = await PagesApi.search(q, scope, signal);
  if (signal.aborted) return [];
  const servers = new Set(rows.filter((entry) => entry.kind === 'document' && entry.space_id).map((entry) => entry.server_id));
  const spacesByServer = new Map<string, Space[]>();
  await Promise.all([...servers].map(async (serverId) => {
    try { spacesByServer.set(serverId, await WorkspaceApi.spaces(serverId, signal)); }
    catch { /* Without a confirmed spaces response, leave restricted results hidden. */ }
  }));
  return visibleSearchRows(rows, spacesByServer);
}

export function Search() {
  const [draft, setDraft] = useState('');
  const [scope, setScope] = useState('');
  const [submitted, setSubmitted] = useState({ query: '', scope: '', submission: 0 });
  const [problem, setProblem] = useState<string | null>(null);
  const { servers } = useStore(places);
  const found = useRead((signal) => submitted.query ? searchWithSpaceAccess(submitted.query, submitted.scope, signal) : Promise.resolve([]),
    [submitted.query, submitted.scope, submitted.submission]);
  return <Page group="Workspace" title="Search" summary="Find messages and documents you already have permission to read.">
    <Card>
      <form className="tp-form-row" onSubmit={(event) => {
        event.preventDefault();
        const value = draft.trim();
        if (value.length < 2) { setProblem('Type at least two characters to search.'); return; }
        setProblem(null);
        setSubmitted({ query: value, scope, submission: submitted.submission + 1 });
      }}>
        <label className="tp-field">Search text<input type="search" className="ui-input" maxLength={200} value={draft}
          onChange={(event) => setDraft(event.currentTarget.value)} placeholder="Words, or a filter like has:file" /></label>
        <label className="tp-field tp-field--short">Community<select className="ui-input" value={scope}
          onChange={(event) => setScope(event.currentTarget.value)}>
          <option value="">All communities</option>
          {servers.map((server) => <option value={server.id} key={server.id}>{server.name}</option>)}
        </select></label>
        <Button type="submit">Search</Button>
      </form>
      {problem ? <Notice tone="bad">{problem}</Notice> : null}
    </Card>
    {submitted.query ? <Card title="Results">
      <LoadState error={found.error} waiting={found.waiting && 'Searching…'} retry={found.retry}
        empty={found.data?.length === 0 ? 'No matches. Try different words or another community.' : undefined} />
      {found.data?.length ? <ResultList rows={found.data} /> : null}
    </Card> : null}
  </Page>;
}

export function Inbox() {
  const [category, setCategory] = useState<'all' | 'mention'>('all');
  return <Page group="Workspace" title="Notifications" summary="Replies, mentions, and other updates for your account.">
    <div className="tp-actions" role="group" aria-label="Notification filter">
      <Button tone="quiet" aria-pressed={category === 'all'} onClick={() => setCategory('all')}>All notifications</Button>
      <Button tone="quiet" aria-pressed={category === 'mention'} onClick={() => setCategory('mention')}>Mentions &amp; replies</Button>
    </div>
    <InboxItems key={category} mentionsOnly={category === 'mention'} />
  </Page>;
}

function InboxItems({ mentionsOnly }: { mentionsOnly: boolean }) {
  const category = mentionsOnly ? 'mention' as const : undefined;
  const [items, setItems] = useState<NotificationRow[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [unread, setUnread] = useState(0);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const inbox = useRead(signal => PagesApi.notifications(signal, '', category), [category]);
  useEffect(() => {
    if (!inbox.data) return;
    setItems(inbox.data.items);
    setUnread(mentionsOnly ? (inbox.data.unreadByCategory?.mention ?? 0) : inbox.data.unreadCount);
    setNext(inbox.data.nextCursor || null);
  }, [inbox.data, mentionsOnly]);
  async function run(action: () => Promise<void>) {
    setBusy(true);
    setProblem(null);
    try { await action(); } catch (error) { setProblem(readable(error)); }
    finally { setBusy(false); }
  }
  return <>
    {!mentionsOnly ? <Button tone="quiet" disabled={busy || !unread} onClick={() => void run(async () => {
      await PagesApi.markAllRead();
      const now = new Date().toISOString();
      setItems((previous) => previous.map((entry) => ({ ...entry, readAt: entry.readAt || now })));
      setUnread(0);
    })}>Mark all read</Button> : null}
    {problem ? <Notice tone="bad">{problem}</Notice> : null}
    <Card title={unread ? unread + ' unread' : mentionsOnly ? 'Mentions and replies' : 'Inbox'}>
      <LoadState error={inbox.error} waiting={inbox.waiting && 'Loading notifications…'} retry={inbox.retry}
        empty={inbox.data && items.length === 0 ? (mentionsOnly ? 'No mentions or replies yet.' : 'No notifications yet.') : undefined} />
      {items.length > 0 ? <ul className="tp-result-list">
        {items.map((entry) => {
          const path = notificationRoute(entry);
          return <li className="tp-result" key={entry.id}>
            <span className={'tp-result-icon' + (!entry.readAt ? ' tp-result-icon--new' : '')}><Icon name="bell" size={17} /></span>
            <div className="tp-result-body">
              <div className="tp-result-header"><strong>{entry.title || entry.type.replaceAll('_', ' ')}</strong><DateLabel value={entry.createdAt} /></div>
              {entry.detail || entry.actor ? <p className="tp-description">{[entry.actor?.displayName || entry.actor?.username, entry.detail].filter(Boolean).join(" · ")}</p> : null}
              <div className="tp-actions">
                {path ? <PageLink to={path}>{entry.context?.serverId && entry.context.messageId && path.includes('?message=') ? 'Open message' : 'Open'}</PageLink> : null}
                {!entry.readAt ? <Button tone="quiet" disabled={busy} onClick={() => void run(async () => {
                  await PagesApi.markRead(entry.id);
                  setItems((previous) => previous.map((item) => item.id === entry.id
                    ? { ...item, readAt: new Date().toISOString() } : item));
                  setUnread((count) => Math.max(0, count - 1));
                })}>Mark read</Button> : null}
              </div>
            </div>
          </li>;
        })}
      </ul> : null}
      {next ? <Button tone="quiet" disabled={busy} onClick={() => void run(async () => {
        const response = await PagesApi.notifications(undefined, next, category);
        setItems((previous) => previous.concat(response.items.filter((row) => !previous.some((item) => row.id === item.id))));
        setUnread(mentionsOnly ? (response.unreadByCategory?.mention ?? 0) : response.unreadCount);
        setNext(response.nextCursor || null);
      })}>Load older</Button> : null}
    </Card>
  </>;
}

export function PlacesDirectory() {
  const state = useStore(places);
  return <Page group="Workspace" title="Communities" summary="Go to a community you’ve joined, or find a new one."
    actions={<><PageLink to="/discover">Discover</PageLink><PageLink to="/servers/new">Create a community</PageLink></>}>
    <LoadState error={state.error} waiting={state.status === 'loading'} retry={() => void loadPlaces(true)}
      empty={state.status === 'ready' && !state.servers.length ? 'You haven’t joined any communities yet.' : undefined} />
    <div className="tp-card-grid">{state.servers.map((row) => <Card key={row.id}
      footer={<PageLink to={communityRoute(row.id)}>Open community</PageLink>}>
      <div className="tp-card-title"><span className="tp-letter" aria-hidden="true">{row.name.slice(0, 1)}</span>
        <h2>{row.name}</h2></div>
      <p className="tp-description">{row.description || 'No description yet.'}</p>
    </Card>)}</div>
  </Page>;
}

export function You({ userId }: { userId: string }) {
  return <Page group="Workspace" title="You" summary="Your Trycord profile, connections and preferences.">
    <div className="tp-card-grid">
      <Card title="Identity"><PageLink to={'/users/' + encodeURIComponent(userId)}>View profile</PageLink><PageLink to="/settings/profile">Edit profile</PageLink></Card>
      <Card title="Connections"><PageLink to="/friends">Friends</PageLink><PageLink to="/dms">Conversations</PageLink></Card>
      <Card title="Preferences"><PageLink to="/settings">All settings</PageLink><PageLink to="/notifications">Inbox</PageLink></Card>
    </div>
  </Page>;
}

export function ServiceStatus() {
  const status = useRead(async () => {
    const [instance, health] = await Promise.all([Api.instance(), Api.health()]);
    return { instance, health };
  }, []);
  return <Page group="Instance" title="Service status" summary="What the connected instance is reporting now."
    actions={<PageLink to="/login">Sign in</PageLink>}>
    <LoadState waiting={status.waiting} error={status.error} retry={status.retry} />
    {status.data ? <Card title={status.data.instance.name || 'Trycord'}>
      <dl className="tp-facts"><div><dt>Health</dt><dd>{status.data.health.status || 'Not reported'}</dd></div>
        <div><dt>Version</dt><dd>{status.data.instance.version || status.data.health.version || 'Not reported'}</dd></div></dl>
    </Card> : null}
    <PublicIncidentTimeline />
  </Page>;
}
