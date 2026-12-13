import { useEffect, useRef, type ReactNode } from 'react';
import { Icon } from '../../ui/Icon';
import { Link } from '../../ui/Link';
import { SETTINGS_GROUPS, SETTINGS_OVERVIEW, settingsEntry } from './directory';
import './settings-surface.css';

export function SettingsNavigation({ pathname }: { pathname: string }) {
  const overview = {
    ...SETTINGS_OVERVIEW,
    current: pathname === SETTINGS_OVERVIEW.to,
  };
  return <nav className="ts-settings-navigation" aria-label="Settings sections">
    <Link to={overview.to} className="ts-settings-nav-link ts-settings-nav-overview" aria-current={overview.current ? 'page' : undefined}>
      <Icon name={overview.icon} size={16} /><span>{overview.title}</span>
    </Link>
    {SETTINGS_GROUPS.map(group => <section key={group.label}>
      <p className="ts-settings-nav-label">{group.label}</p>
      {group.entries.map(entry => <Link key={entry.to} to={entry.to} className="ts-settings-nav-link"
        aria-current={pathname === entry.to ? 'page' : undefined}>
        <Icon name={entry.icon} size={16} /><span>{entry.title}</span>
      </Link>)}
    </section>)}
  </nav>;
}

export function SettingsSurface({ path, children }: { path?: string; children: ReactNode }) {
  const entry = path ? settingsEntry(path) : undefined;
  const surface = useRef<HTMLDivElement>(null);
  const oldPath = useRef(path);
  const sectionMenu = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    if (path === oldPath.current) return;
    oldPath.current = path;
    if (sectionMenu.current) sectionMenu.current.open = false;
    const stage = surface.current?.closest('.tb-stage');
    if (stage) stage.scrollTop = 0;
    surface.current?.focus({ preventScroll: true });
  }, [path]);
  return <div ref={surface} tabIndex={-1} className={'ts-settings-surface' + (path ? '' : ' ts-settings-standalone')}>
    {entry ? <div className="ts-settings-route">
      <nav aria-label="Settings breadcrumb">
        <Link to="/settings">Settings</Link><Icon name="chevron-right" size={13} />
        <span aria-current="page">{entry.title}</span>
      </nav>
      <details className="ts-settings-menu" ref={sectionMenu}>
        <summary>Sections <Icon name="chevron-down" size={14} /></summary>
        <div onClick={event => {
          if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
          const link = (event.target as Element).closest('a');
          if (link?.matches('[aria-current="page"]') && sectionMenu.current) {
            sectionMenu.current.open = false;
            sectionMenu.current.querySelector('summary')?.focus();
          }
        }}><SettingsNavigation pathname={path!} /></div>
      </details>
    </div> : null}
    {children}
  </div>;
}

export function SettingsPage({ title, summary, actions, links, children }: {
  title: string; summary: string; actions?: ReactNode; children: ReactNode;
  links?: readonly { id: string; name: string }[];
}) {
  const page = useRef<HTMLElement>(null);
  return <section ref={page} className="tb-page ts-settings-page">
    <header className="tb-page-head ts-settings-heading">
      <div><h1 className="tb-title">{title}</h1><p className="tb-lede">{summary}</p></div>
      {actions ? <div className="ts-settings-heading-actions">{actions}</div> : null}
    </header>
    {links?.length ? <nav className="ts-settings-jump" aria-label={'On this page: ' + title}>
      {links.map(({ id, name }) => <button key={id} type="button" className="ui-button ui-button--quiet"
        onClick={() => {
          const heading = page.current?.querySelector<HTMLElement>('#setting-' + id);
          heading?.focus({ preventScroll: true });
          heading?.scrollIntoView?.({ block: 'start' });
        }}>{name}</button>)}
    </nav> : null}
    {children}
  </section>;
}

export function SettingsPanel({ id, title, description, children, footer, caution = false }: {
  id?: string; title: string; description?: string; children: ReactNode; footer?: ReactNode; caution?: boolean;
}) {
  const headingId = id ? 'setting-' + id : undefined;
  return <section className={'ui-card ts-settings-panel' + (caution ? ' ts-settings-panel-danger' : '')} aria-labelledby={headingId}>
    <header className="ts-settings-panel-head">
      <h2 className="ui-card-title" id={headingId} tabIndex={id ? -1 : undefined}>{title}</h2>
      {description ? <p>{description}</p> : null}
    </header>
    <div className="ui-card-body">{children}</div>
    {footer ? <div className="ui-card-footer">{footer}</div> : null}
  </section>;
}
