import { useEffect, useRef, useState, type ReactNode } from 'react';
import { PagesApi, communityRoute } from '../platform/pagesApi';
import { workspaceRoute, workspaceSections, type WorkspaceArea } from '../platform/workspaceApi';
import { Icon } from '../ui/Icon';
import { Link } from '../ui/Link';
import { Button, Card } from '../ui/primitives';
import { PageLink, readable, useRead } from './PageDirectory';
import './workspace.css';

export function WorkspaceReadState({ error, waiting, empty, retry, skeleton }: {
  error?: string | null; waiting?: string | boolean; empty?: string; retry?: () => void; skeleton?: 'cards' | 'rows';
}) {
  const resolved = useRef(false);
  useEffect(() => { if (!waiting && !error) resolved.current = true; }, [waiting, error]);
  if (error) return <div className="tw-read-error">
    <div role="alert"><strong>Couldn’t load this content</strong><p>{error}</p></div>
    {retry ? <Button tone="quiet" onClick={retry}>Try again</Button> : null}
  </div>;
  if (waiting) return <div className="tw-loading">
    <p role="status">{typeof waiting === 'string' ? waiting : 'Loading workspace content…'}</p>
    {skeleton && !resolved.current ? <div className={'tw-skeleton tw-skeleton--' + skeleton} aria-hidden="true">
      {[0, 1, 2].map((row) => <span className="tw-skeleton-item" key={row}><i /><i /></span>)}
    </div> : null}
  </div>;
  return empty ? <p className="tw-empty">{empty}</p> : null;
}

export class WorkspaceFieldError extends Error {
  constructor(message: string, readonly fieldId: string) { super(message); }
}

export function WorkspaceActionError({ problem, fieldId }: { problem: string; fieldId?: string }) {
  const summary = useRef<HTMLDivElement>(null);
  useEffect(() => { summary.current?.focus(); }, [problem, fieldId]);
  return <div className="tw-action-error" role="alert" tabIndex={-1} ref={summary}>
    <strong>Check before continuing</strong>
    <p id={fieldId ? fieldId + "-problem" : undefined}>{fieldId ? <a href={'#' + fieldId} onClick={(event) => {
      const field = document.getElementById(fieldId);
      if (field) { event.preventDefault(); field.focus(); }
    }}>{problem}</a> : problem}</p>
  </div>;
}

export function useWorkspaceAccess(server: string) {
  const overview = useRead((signal) => PagesApi.community(server, signal), [server]);
  const can = (permission: string) => !!(overview.data?.is_owner || overview.data?.permissions?.includes('*')
    || overview.data?.permissions?.includes(permission));
  return { overview, can };
}
export function useWorkspaceAction() {
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<{ message: string; fieldId?: string } | null>(null);
  const pending = useRef(false);
  const [notice, setNotice] = useState<string | null>(null);
  async function run(action: () => Promise<void>, success?: string) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true); setFailure(null); setNotice(null);
    try { await action(); if (success) setNotice(success); }
    catch (error) { setFailure({ message: readable(error), fieldId: error instanceof WorkspaceFieldError ? error.fieldId : undefined }); }
    finally { pending.current = false; setBusy(false); }
  }
  return {
    busy, run, problem: failure?.message ?? null, invalid: failure?.fieldId,
    clear: () => { setFailure(null); setNotice(null); },
    feedback: failure ? <WorkspaceActionError problem={failure.message} fieldId={failure.fieldId} />
      : notice ? <p className="tw-action-success" role="status">{notice}</p> : null,
  };
}
export function WorkspaceLayout({ server, area, title, summary, actions, children }: {
  server: string; area?: WorkspaceArea; title: string; summary: string; actions?: ReactNode; children: ReactNode;
}) {
  return <section className="tb-page tp-directory tw-workspace" aria-label="Community workspace">
    <header className="tb-page-head tw-page-head">
      <div><p className="tb-kicker">Community workspace</p><h1 className="tb-title">{title}</h1>
        <p className="tb-lede">{summary}</p></div>
      {actions ? <div className="tp-actions tw-header-actions">{actions}</div> : null}
    </header>
    <nav className="tw-workspace-nav" aria-label="Workspace pages">
      <Link to={communityRoute(server)}>Community</Link>
      <Link to={workspaceRoute(server)} aria-current={!area ? 'page' : undefined}>Workspace</Link>
      {workspaceSections.map((section) => <Link key={section.id} to={workspaceRoute(server, section.id)}
        aria-current={area === section.id ? 'page' : undefined}>{section.label}</Link>)}
    </nav>
    {children}
  </section>;
}
export function WorkspaceHub({ server }: { server: string }) {
  const { overview } = useWorkspaceAccess(server);
  return <WorkspaceLayout server={server} title="Workspace" summary={overview.data
    ? 'Shared pages, plans and decisions in ' + overview.data.name + '.'
    : 'Shared pages, plans and decisions in this community.'}>
    <WorkspaceReadState skeleton="cards" waiting={overview.waiting && 'Loading workspace…'} error={overview.error} retry={overview.retry} />
    {overview.data ? <div className="tp-card-grid">{workspaceSections.map((section) => (
      <Card key={section.id} footer={<PageLink to={workspaceRoute(server, section.id)}>Open {section.label.toLowerCase()}</PageLink>}>
        <div className="tp-card-title"><span className="tp-result-icon"><Icon name={section.icon} size={19} /></span>
          <h2>{section.label}</h2></div>
        <p className="tp-description">{section.description}</p>
      </Card>
    ))}</div> : null}
  </WorkspaceLayout>;
}
