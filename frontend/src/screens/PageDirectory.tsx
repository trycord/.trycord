import { CommunityTemplateMarket } from '../features/community/CommunityTemplateMarket';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Api } from '../platform/api';
import { webBuild } from '../platform/buildIdentity';
import { loadPlaces, places } from '../platform/places';
import { navigate } from '../platform/router';
import { session } from '../platform/session';
import { useStore } from '../platform/useStore';
import { Link } from '../ui/Link';
import { Button, Card, Notice } from '../ui/primitives';
import { Icon } from '../ui/Icon';
import { PagesApi, communityRoute, notificationRoute, type SearchRow, type NotificationRow } from '../platform/pagesApi';
import { WorkspaceApi, workspaceRoute, type Space } from '../platform/workspaceApi';
import { PublicIncidentTimeline } from './IncidentConsole';
import './page-directory.css';
import './personal-directory.css';

export function readable(error: unknown) {
  return error instanceof Error ? error.message : 'Something went wrong.';
}
export function Page({ group, title, summary, actions, children, className }: {
  group: string; title: string; summary: string; actions?: ReactNode; children: ReactNode; className?: string;
}) {
  const heading = useId();
  return <section className={'tb-page tp-directory' + (className ? ' ' + className : '')} aria-labelledby={heading}>
    <header className="tb-page-head tp-page-heading">
      <div className="tp-page-intro">
        <p className="tb-kicker">{group}</p>
        <h1 className="tb-title" id={heading}>{title}</h1>
        <p className="tb-lede">{summary}</p>
      </div>
      {actions ? <div className="tp-actions tp-page-actions">{actions}</div> : null}
    </header>
    {children}
  </section>;
}
export function PageLink({ to, children, profileWorkspace }: { to: string; children: ReactNode; profileWorkspace?: boolean }) {
  return <Link className="ui-button ui-button--quiet tp-link" to={to} profileWorkspace={profileWorkspace}>{children}</Link>;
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
  if (waiting) return <p className="tp-empty tp-loading" role="status">
    <span className="tp-loading-mark" aria-hidden="true" />
    {typeof waiting === 'string' ? waiting : 'Loading…'}
  </p>;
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

type DiscoveryQuery = { query: string; page: number };

function DirectoryLoading({ label, cards = 2 }: { label: string; cards?: number }) {
  return <div className="tp-directory-loading" role="status">
    <p>{label}</p>
    <div className="tp-community-grid" aria-hidden="true">
      {Array.from({ length: cards }, (_, index) => <div className="tp-directory-placeholder" key={index}><i /><i /><i /></div>)}
    </div>
  </div>;
}

export function Discover({ signedIn, section = 'communities' }: { signedIn: boolean; section?: 'communities' | 'templates' }) {
  const [draft, setDraft] = useState('');
  const [search, setSearch] = useState<DiscoveryQuery>({ query: '', page: 1 });
  const showTemplates = section === 'templates';
  return <Page group={showTemplates ? 'Discover' : 'Public directory'} title={showTemplates ? 'Template marketplace' : 'Discover'}
    summary={showTemplates ? 'Browse free starter layouts shared on this instance. Preview the channels, use a template or download it for another instance.'
      : 'Find public communities that opted into this instance’s directory.'}
    actions={signedIn ? <PageLink to="/servers/new">Create a community</PageLink>
      : <PageLink to={showTemplates ? '/login?next=%2Fdiscover%2Ftemplates' : '/login'}>Sign in</PageLink>}>
    <div className="tp-directory-band tp-discover-band">
      <nav className="tp-discover-tabs" aria-label="Discover sections">
        <Link className="tp-discover-tab"
          to="/discover" aria-current={!showTemplates ? 'page' : undefined}>Communities</Link>
        <Link className="tp-discover-tab"
          to="/discover/templates" aria-current={showTemplates ? 'page' : undefined}>Free templates</Link>
      </nav>
      {signedIn && !showTemplates ? <Link className="tp-discover-federation" to="/federation">
        <Icon name="globe" />Explore federated communities<Icon name="chevron-right" size={14} />
      </Link> : null}
    </div>
    {section === 'templates' ? <CommunityTemplateMarket signedIn={signedIn} />
      : <DiscoverCommunities signedIn={signedIn} draft={draft} setDraft={setDraft} search={search} setSearch={setSearch} />}
  </Page>;
}

function DiscoverCommunities({ signedIn, draft, setDraft, search, setSearch }: {
  signedIn: boolean; draft: string; setDraft: (value: string) => void; search: DiscoveryQuery; setSearch: (value: DiscoveryQuery) => void;
}) {
  const [joining, setJoining] = useState<string | null>(null);
  const [problem, setProblem] = useState<{ id: string; text: string } | null>(null);
  const { servers } = useStore(places);
  const result = useRead((signal) => PagesApi.discover(search.query, search.page, signal), [search.query, search.page]);
  async function join(serverId: string) {
    if (!signedIn || joining !== null) return;
    setJoining(serverId);
    setProblem(null);
    try {
      await PagesApi.joinPublic(serverId);
      void loadPlaces(true);
      navigate(communityRoute(serverId));
    } catch (error) { setProblem({ id: serverId, text: readable(error) }); }
    finally { setJoining(null); }
  }
  function apply(query: string) {
    setProblem(null);
    if (query === search.query && search.page === 1) result.retry();
    else setSearch({ query, page: 1 });
  }
  return <section className="tp-directory-section" aria-label="Public communities on this instance">
    <Card>
      <form className="tp-form-row tp-directory-form" onSubmit={(event) => {
        event.preventDefault();
        apply(draft.trim());
      }}>
        <div className="tp-directory-search">
          <label className="tp-field">Find a community<input className="ui-input" type="search" value={draft} maxLength={100}
            onChange={(event) => setDraft(event.currentTarget.value)} placeholder="Name or topic" /></label>
          <Button type="submit">Search</Button>
        </div>
        {search.query ? <Button type="button" tone="quiet" onClick={() => { setDraft(''); apply(''); }}>Clear search</Button> : null}
      </form>
    </Card>
    {result.waiting ? <DirectoryLoading label="Reading the public directory…" /> : null}
    <LoadState error={result.error} retry={result.retry}
      empty={!result.waiting && result.data?.items.length === 0 ? 'No public communities match that search.' : undefined} />
    {!result.waiting && result.data ? <p className="tp-meta tp-directory-summary" role="status">
      {result.data.total} {result.data.total === 1 ? 'public community' : 'public communities'}{search.query ? <> matching “{search.query}”</> : null} on this instance
    </p> : null}
    {!result.waiting && result.data?.items.length ? <ul className="tp-community-grid">
      {result.data.items.map((row) => {
        const joined = servers.some((entry) => entry.id === row.id);
        const failedJoin = problem?.id === row.id ? problem.text : null;
        return <li key={row.id}><Card footer={<>
          {failedJoin ? <Notice tone="bad">{failedJoin}</Notice> : null}
          {signedIn
            ? joined ? <Link className="ui-button ui-button--quiet tp-link" to={communityRoute(row.id)} aria-label={'Open ' + row.name}>Open community<span className="tb-iphone-community-arrow" aria-hidden="true"><Icon name="chevron-right" size={16} /></span></Link>
              : <Button type="button" disabled={joining !== null} onClick={() => void join(row.id)} aria-label={'Join ' + row.name}>
                {joining === row.id ? 'Joining…' : failedJoin ? 'Retry joining' : 'Join community'}</Button>
            : <Link className="ui-button ui-button--quiet tp-link" to="/login" aria-label={'Sign in to join ' + row.name}>Sign in to join</Link>}
        </>}>
          <div className="tp-card-title"><span className="tp-letter" aria-hidden="true">{Array.from(row.name)[0]}</span>
            <div><h2>{row.name}</h2><p className="tp-meta">{joined ? 'Joined' : 'Public listing'}</p></div>
          </div>
          {row.description ? <p className="tp-description">{row.description}</p> : null}
          {row.member_count != null || row.channel_count != null ? <p className="tp-meta">
            {[row.member_count == null ? null : row.member_count + (row.member_count === 1 ? ' member' : ' members'),
              row.channel_count == null ? null : row.channel_count + (row.channel_count === 1 ? ' channel' : ' channels')].filter(Boolean).join(' · ')}
          </p> : null}
        </Card></li>;
      })}
    </ul> : null}
    {result.data && result.data.pages > 1 ? <nav className="tp-pager" aria-label="Discovery pages">
      <Button tone="quiet" disabled={result.waiting || search.page === 1} onClick={() => { setProblem(null); setSearch({ ...search, page: search.page - 1 }); }}>Previous</Button>
      <span>Page {search.page} of {result.data.pages}</span>
      <Button tone="quiet" disabled={result.waiting || search.page >= result.data.pages} onClick={() => { setProblem(null); setSearch({ ...search, page: search.page + 1 }); }}>Next</Button>
    </nav> : null}
  </section>;
}

function ResultList({ rows }: { rows: SearchRow[] }) {
  return <ul className="tp-result-list p9-search-list" aria-label="Search results">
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
  const input = useRef<HTMLInputElement>(null);
  const { servers } = useStore(places);
  const found = useRead((signal) => submitted.query ? searchWithSpaceAccess(submitted.query, submitted.scope, signal) : Promise.resolve([]),
    [submitted.query, submitted.scope, submitted.submission]);
  return <Page group="Workspace" title="Search" summary="Find messages and documents you already have permission to read.">
    <Card>
      <form className="p9-search-form" onSubmit={(event) => {
        event.preventDefault();
        const value = draft.trim();
        if (value.length < 2) { setProblem('Type at least two characters to search.'); input.current?.focus(); return; }
        setProblem(null);
        setSubmitted({ query: value, scope, submission: submitted.submission + 1 });
      }}>
        <div className="tp-field p9-search-query">
          <label htmlFor="p9-search-query">Search text</label>
          <input id="p9-search-query" type="search" className="ui-input" maxLength={200} value={draft} ref={input}
            aria-invalid={problem ? true : undefined} aria-describedby={problem ? 'p9-search-error p9-search-hint' : 'p9-search-hint'}
            onChange={(event) => { setDraft(event.currentTarget.value); if (problem) setProblem(null); }}
            placeholder="Words or a search filter" />
          <span id="p9-search-hint" className="tb-muted">Try a few words, or a filter like <code>has:file</code>.</span>
        </div>
        <label className="tp-field">Community<select className="ui-input" value={scope}
          onChange={(event) => setScope(event.currentTarget.value)}>
          <option value="">All communities</option>
          {servers.map((server) => <option value={server.id} key={server.id}>{server.name}</option>)}
        </select></label>
        <Button type="submit">Search</Button>
        {problem ? <p id="p9-search-error" className="ui-field-note ui-field-note--bad" role="alert">{problem}</p> : null}
      </form>
    </Card>
    {submitted.query ? <section className="p9-personal-results" aria-label="Search results" aria-busy={found.waiting}>
      <Card title="Results">
        <p className="p9-results-context">Search for <strong>{submitted.query}</strong>{submitted.scope
          ? ' in ' + (servers.find(server => server.id === submitted.scope)?.name || 'the selected community') : ' across your communities'}</p>
        <LoadState error={found.error} waiting={found.waiting && 'Searching…'} retry={found.retry}
          empty={found.data?.length === 0 ? 'No matches. Try different words or another community.' : undefined} />
        {found.data?.length ? <><p className="tb-muted" role="status">{found.data.length} {found.data.length === 1 ? 'result' : 'results'}</p>
          <ResultList rows={found.data} /></> : null}
      </Card>
    </section> : <p className="tb-muted">Results will appear after you run a search.</p>}
  </Page>;
}

export function Inbox() {
  const [category, setCategory] = useState<'all' | 'mention'>('all');
  return <Page group="Workspace" title="Notifications" summary="Replies, mentions, and other updates for your account.">
    <div className="tp-actions p9-inbox-filters" role="group" aria-label="Notification filter">
      <Button tone={category === 'all' ? 'primary' : 'quiet'} aria-pressed={category === 'all'} onClick={() => setCategory('all')}>All notifications</Button>
      <Button tone={category === 'mention' ? 'primary' : 'quiet'} aria-pressed={category === 'mention'} onClick={() => setCategory('mention')}>Mentions &amp; replies</Button>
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
    <div className="p9-inbox-snapshot">
    {inbox.data ? <p className="tb-muted" role="status">{unread ? unread + ' unread' : 'No unread notifications'}</p> : null}
    {!mentionsOnly && inbox.data ? <Button tone="quiet" disabled={busy || !unread} onClick={() => void run(async () => {
      await PagesApi.markAllRead();
      const now = new Date().toISOString();
      setItems((previous) => previous.map((entry) => ({ ...entry, readAt: entry.readAt || now })));
      setUnread(0);
    })}>Mark all read</Button> : null}
    </div>
    {problem ? <Notice tone="bad">{problem}</Notice> : null}
    <section className="p9-personal-results p9-inbox-results" aria-label={mentionsOnly ? 'Mentions and replies' : 'Notification history'} aria-busy={inbox.waiting || busy}>
    <Card title={mentionsOnly ? 'Mentions and replies' : 'Inbox'}>
      <LoadState error={inbox.error} waiting={inbox.waiting && 'Loading notifications…'} retry={inbox.retry}
        empty={inbox.data?.items.length === 0 && items.length === 0 ? (mentionsOnly ? 'No mentions or replies yet.' : 'No notifications yet.') : undefined} />
      {items.length > 0 ? <ul className="tp-result-list">
        {items.map((entry) => {
          const path = notificationRoute(entry);
          return <li className={'tp-result p9-inbox-entry' + (!entry.readAt ? ' p9-inbox-entry--unread' : '')} key={entry.id}>
            <span className={'tp-result-icon' + (!entry.readAt ? ' tp-result-icon--new' : '')}><Icon name="bell" size={17} /></span>
            <div className="tp-result-body">
              <div className="tp-result-header"><strong>{entry.title || entry.type.replaceAll('_', ' ')}</strong>{!entry.readAt ? <span className="p9-inbox-unread">Unread</span> : null}<DateLabel value={entry.createdAt} /></div>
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
      })}>{busy ? 'Working…' : 'Load older'}</Button> : null}
    </Card>
    </section>
  </>;
}

export function PlacesDirectory() {
  const state = useStore(places);
  const [filter, setFilter] = useState('');
  const query = filter.trim().toLocaleLowerCase();
  const visible = state.servers.filter(row => !query || [row.name, row.description]
    .some(field => field?.toLocaleLowerCase().includes(query)));
  const loading = state.status === 'loading' || state.status === 'idle';
  useEffect(() => { if (state.status === 'idle') void loadPlaces(); }, [state.status]);
  return <Page className="tb-iphone-community-directory" group="Workspace" title="Communities" summary="Open a local community you’ve joined. Communities relayed from another instance are listed separately in Continuum."
    actions={<><PageLink to="/discover">Discover</PageLink><PageLink to="/servers/new">Create a community</PageLink></>}>
    <section className="tp-directory-section" aria-label="Joined local communities">
      {state.servers.length ? <Card><label className="tp-field">Filter your communities
        <input className="ui-input" type="search" value={filter} maxLength={100}
          onChange={event => setFilter(event.currentTarget.value)} placeholder="Name or description" />
      </label></Card> : null}
      {loading && !state.servers.length ? <DirectoryLoading label="Reading your communities…" /> : null}
      <LoadState error={state.error} retry={() => void loadPlaces(true)}
        empty={state.status === 'ready' && !state.servers.length ? 'You haven’t joined any communities yet.' : undefined} />
      {query && !visible.length && state.servers.length ? <p className="tp-empty" role="status">No joined communities match this filter.</p> : null}
      {visible.length ? <ul className="tp-community-grid">{visible.map((row) => <li key={row.id}><Card
        footer={<Link className="ui-button ui-button--quiet tp-link" to={communityRoute(row.id)} aria-label={'Open ' + row.name}>Open community<span className="tb-iphone-community-arrow" aria-hidden="true"><Icon name="chevron-right" size={16} /></span></Link>}>
        <div className="tp-card-title"><span className="tp-letter" aria-hidden="true">{Array.from(row.name)[0]}</span>
          <div><h2>{row.name}</h2><p className="tp-meta">Joined</p></div></div>
        {row.description ? <p className="tp-description">{row.description}</p> : null}
      </Card></li>)}</ul> : null}
      <div className="tp-directory-band"><p className="tp-meta">Looking for a community from another instance?</p>
        <PageLink to="/federation">Explore federated communities</PageLink></div>
    </section>
  </Page>;
}

export function You({ userId }: { userId: string }) {
  const items = [
    { description: 'See the profile other members can open.', icon: 'users', to: '/users/' + encodeURIComponent(userId), label: 'View profile' },
    { description: 'Change your name, bio, images or presence.', icon: 'edit', to: '/settings/profile', label: 'Edit profile' },
    { description: 'See your friends and manage requests.', icon: 'users', to: '/friends', label: 'Friends' },
    { description: 'Open your direct and group messages.', icon: 'message', to: '/dms', label: 'Conversations' },
    { description: 'Manage your account and personal preferences.', icon: 'settings', to: '/settings', label: 'All settings' },
    { description: 'Check mentions, replies and updates.', icon: 'bell', to: '/notifications', label: 'Inbox' },
    { description: 'Open and organise your saved items.', icon: 'bookmark', to: '/collections', label: 'Collections' },
  ];
  return <Page group="Account" title="You" summary="Your Trycord profile, connections and preferences.">
    <ul className="p9-you-links" aria-label="Account destinations">
      {items.map(item => <li key={item.to}><Link className="p9-you-link" to={item.to}>
        <span className="tp-result-icon"><Icon name={item.icon} size={18} /></span>
        <span><strong>{item.label}</strong><small>{item.description}</small></span>
        <Icon name="chevron-right" size={15} />
      </Link></li>)}
    </ul>
  </Page>;
}

export function ServiceStatus() {
  const signedIn = useStore(session).status === 'signed-in';
  const instance = useRead(Api.instance, []);
  const status = useRead(async () => {
    const health = await Api.health();
    // Current instances return ok/db; keep the older display fields for servers
    // running a previous version. Never infer health from an absent field.
    const wire = health as typeof health & { ok?: boolean; db?: string };
    return { health: wire, checkedAt: new Date().toISOString() };
  }, []);
  const health = status.data?.health;
  const reported = health?.ok === true ? 'Responding' : health?.ok === false ? 'Reports a problem' : health?.status || 'Not reported';
  const database = health?.db === 'ok' ? 'Reachable' : health?.db === 'unreachable' ? 'Unreachable' : health?.database || 'Not reported';
  return <Page group="Instance" title="Service status" summary="Live checks for your connected instance and the web app build you’re using."
    actions={!signedIn ? <PageLink to="/login">Sign in</PageLink> : undefined}>
    <section className="tp-directory-section" aria-label="Current instance checks">
      <div className="tp-directory-band">
        <div><h2>{instance.data?.name || 'Connected instance'}</h2>
          {status.data ? <p className="tp-meta">Last checked <time dateTime={status.data.checkedAt}>{new Date(status.data.checkedAt).toLocaleTimeString()}</time></p> : null}
        </div>
        <Button type="button" tone="quiet" disabled={status.waiting || instance.waiting} onClick={() => { status.retry(); instance.retry(); }}>
          {status.waiting ? 'Checking…' : 'Check again'}
        </Button>
      </div>
      <div className="tp-build-stamp" aria-label="Web app build">
        <span className="tp-build-mark"><Icon name="activity" size={18} /></span>
        <div><p className="tp-meta">Web app</p><strong>{webBuild.name}</strong><p className="tp-meta">{webBuild.version}</p></div>
      </div>
      {instance.error ? <p className="tp-meta" role="status">Instance details could not be loaded.</p> : null}
      {status.waiting ? <DirectoryLoading label="Checking the application API and database…" cards={1} />
        : status.error ? <Notice tone="bad">The health check did not succeed. The application or its database may be unavailable. {status.error}</Notice>
        : health ? <Card><dl className="tp-facts tp-status-facts">
          <div><dt>Application API</dt><dd>{reported}</dd></div>
          <div><dt>Database</dt><dd>{database}</dd></div>
          <div><dt>Connected server version</dt><dd>{health.version || instance.data?.version || 'Not reported'}</dd></div>
        </dl></Card> : null}
    </section>
    <PublicIncidentTimeline />
  </Page>;
}
