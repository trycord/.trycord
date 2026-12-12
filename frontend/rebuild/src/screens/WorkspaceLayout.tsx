import { useState, type ReactNode } from 'react';
import { PagesApi, communityRoute } from '../platform/pagesApi';
import { WorkspaceApi, safeWorkspaceLink, workspaceRoute, workspaceSections, type WorkspaceArea } from '../platform/workspaceApi';
import { Icon } from '../ui/Icon';
import { Link } from '../ui/Link';
import { Button, Card, Notice } from '../ui/primitives';
import { LoadState, Page, PageLink, readable, useRead } from './PageDirectory';
import './workspace.css';

export function useWorkspaceAccess(server: string) {
  const overview = useRead((signal) => PagesApi.community(server, signal), [server]);
  const can = (permission: string) => !!(overview.data?.is_owner || overview.data?.permissions?.includes('*')
    || overview.data?.permissions?.includes(permission));
  return { overview, can };
}
export function useWorkspaceAction() {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  async function run(action: () => Promise<void>, success?: string) {
    if (busy) return;
    setBusy(true); setProblem(null); setNotice(null);
    try { await action(); if (success) setNotice(success); }
    catch (error) { setProblem(readable(error)); }
    finally { setBusy(false); }
  }
  return {
    busy, run, problem, clear: () => { setProblem(null); setNotice(null); },
    feedback: problem ? <Notice tone="bad">{problem}</Notice> : notice ? <Notice tone="good">{notice}</Notice> : null,
  };
}
export function WorkspaceLayout({ server, area, title, summary, actions, children }: {
  server: string; area?: WorkspaceArea; title: string; summary: string; actions?: ReactNode; children: ReactNode;
}) {
  return <Page group="Community workspace" title={title} summary={summary} actions={actions}>
    <nav className="tp-subnav" aria-label="Workspace pages">
      <Link to={communityRoute(server)}>Community</Link>
      <Link to={workspaceRoute(server)} aria-current={!area ? 'page' : undefined}>Workspace</Link>
      {workspaceSections.map((section) => <Link key={section.id} to={workspaceRoute(server, section.id)}
        aria-current={area === section.id ? 'page' : undefined}>{section.label}</Link>)}
    </nav>
    {children}
  </Page>;
}
export function WorkspaceHub({ server }: { server: string }) {
  const { overview } = useWorkspaceAccess(server);
  return <WorkspaceLayout server={server} title="Workspace" summary={overview.data
    ? 'Shared pages, plans and decisions in ' + overview.data.name + '.'
    : 'Shared pages, plans and decisions in this community.'}>
    <LoadState waiting={overview.waiting} error={overview.error} retry={overview.retry} />
    {overview.data ? <div className="tp-card-grid">{workspaceSections.map((section) => (
      <Card key={section.id} footer={<PageLink to={workspaceRoute(server, section.id)}>Open {section.label.toLowerCase()}</PageLink>}>
        <div className="tp-card-title"><span className="tp-result-icon"><Icon name={section.icon} size={19} /></span>
          <h2>{section.label}</h2></div>
        <p className="tp-description">{section.description}</p>
      </Card>
    ))}</div> : null}
  </WorkspaceLayout>;
}
export function WorkspaceSpaces({ server, item }: { server: string; item?: string }) {
  const { can } = useWorkspaceAccess(server);
  const spaces = useRead((signal) => WorkspaceApi.spaces(server, signal), [server]);
  const detail = useRead((signal) => item ? WorkspaceApi.space(server, item, signal) : Promise.resolve(null), [server, item]);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const action = useWorkspaceAction();
  const space = detail.data;
  if (item) return <WorkspaceLayout area="spaces" server={server} title={space?.name || 'Space'}
    summary={space?.description || 'References visible to members of this space.'}>
    <LoadState waiting={detail.waiting} error={detail.error} retry={detail.retry} />
    {space ? <Card title="Space references">
      <LoadState empty={space.items.length === 0 ? 'There are no visible references in this space yet.' : undefined} />
      {space.items.length ? <ul className="tp-result-list">
        {space.items.map((row) => {
          const label = row.title || (row.kind === 'resource' ? 'Resource link' : row.kind);
          const target = row.targetId && (row.kind === 'channel' ? communityRoute(server, row.targetId)
            : row.kind === 'document' ? workspaceRoute(server, 'documents', row.targetId)
            : row.kind === 'board' ? workspaceRoute(server, 'boards', row.targetId) : null);
          const external = row.kind === 'resource' ? safeWorkspaceLink(row.url) : null;
          return <li className="tp-result" key={row.id}><div className="tp-result-body">
            {target ? <Link className="tb-list-link" to={target}><strong>{label}</strong></Link>
              : external ? <a href={external} target="_blank" rel="noopener noreferrer">{label}</a> : <strong>{label}</strong>}
            <span className="tp-meta">{row.kind}</span>
          </div></li>;
        })}
      </ul> : null}
    </Card> : null}
  </WorkspaceLayout>;
  return <WorkspaceLayout area="spaces" server={server} title="Spaces" summary="Find related channels, documents and resources together."
    actions={can('MANAGE_CHANNELS') ? <Button onClick={() => { action.clear(); setAdding(!adding); }}>{adding ? 'Cancel' : 'New space'}</Button> : null}>
    {adding ? <Card title="Create a shared space">
      <form className="tp-stack" onSubmit={(event) => {
        event.preventDefault();
        if (!name.trim()) return;
        void action.run(async () => {
          await WorkspaceApi.createSpace(server, name.trim(), description.trim());
          setAdding(false); setName(''); setDescription(''); spaces.retry();
        });
      }}>
        <label className="tp-field">Name<input className="ui-input" value={name} onChange={(event) => setName(event.currentTarget.value)}
          required maxLength={64} /></label>
        <label className="tp-field">Description<textarea className="ui-input" value={description}
          onChange={(event) => setDescription(event.currentTarget.value)} maxLength={1000} rows={3} /></label>
        {action.feedback}<div><Button type="submit" disabled={action.busy}>Create space</Button></div>
      </form>
    </Card> : null}
    <LoadState waiting={spaces.waiting} error={spaces.error} retry={spaces.retry}
      empty={spaces.data?.length === 0 ? 'No spaces are visible to you yet.' : undefined} />
    {spaces.data?.length ? <div className="tp-card-grid">{spaces.data.map((row) => <Card key={row.id} title={row.name}
      footer={<PageLink to={workspaceRoute(server, 'spaces', row.id)}>Open space</PageLink>}>
      <p className="tp-description">{row.description || 'No description yet.'}</p>
      <p className="tp-meta">{row.items.length} visible references{row.isPrivate ? ' · Restricted space' : ''}</p>
    </Card>)}</div> : null}
  </WorkspaceLayout>;
}
