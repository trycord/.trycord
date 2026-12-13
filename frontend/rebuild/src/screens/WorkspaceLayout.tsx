import { useState, type ReactNode } from 'react';
import { PagesApi, communityRoute } from '../platform/pagesApi';
import { workspaceRoute, workspaceSections, type WorkspaceArea } from '../platform/workspaceApi';
import { Icon } from '../ui/Icon';
import { Link } from '../ui/Link';
import { Card, Notice } from '../ui/primitives';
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
