import { useTranslation } from '../../platform/useTranslation';
import { useEffect, useRef, type ReactNode } from 'react';
import { Icon } from '../../ui/Icon';
import { Link } from '../../ui/Link';
import { SETTINGS_ENTRIES, SETTINGS_GROUPS, SETTINGS_OVERVIEW, isBasicSettingsPath, settingsEntry } from './directory';
import { setSettingsPresentation, useSettingsPresentation } from './presentation';
import './settings-surface.css';
import './settings-iphone.css';

export function SettingsModeControl() {
  const mode = useSettingsPresentation();
  return <div className="ts-settings-modes" role="group" aria-label="Settings view">
    {(['basic', 'advanced'] as const).map(value => <button key={value} type="button" className="ui-button ui-button--quiet"
      aria-pressed={mode === value} onClick={() => setSettingsPresentation(value)}>
      {value === 'basic' ? 'Basic' : 'Advanced'}
    </button>)}
  </div>;
}

export function AdvancedSettings({ title, children }: { title: string; children: ReactNode }) {
  const mode = useSettingsPresentation();
  // Keep the same mounted controls when the presentation changes, including
  // unsaved input or asynchronous feedback in an editor.
  return <details className="ts-settings-disclosure" open={mode === 'advanced' || undefined} data-mode={mode}>
    <summary>{title}<Icon name="chevron-down" size={14} /></summary>
    <div>{children}</div>
  </details>;
}

export function SettingsNavigation({ pathname }: { pathname: string }) {
  const { t } = useTranslation();
  const names: Record<string, string> = { '/settings/language': 'language.title', '/settings/appearance': 'settings.appearance', '/settings/notifications': 'nav.notifications' };
  const mode = useSettingsPresentation();
  const extra = SETTINGS_ENTRIES.filter(entry => !isBasicSettingsPath(entry.to));
  const link = (entry: { to: string; title: string; icon: string }) => <Link key={entry.to} to={entry.to}
    className="ts-settings-nav-link" aria-current={pathname === entry.to ? 'page' : undefined}>
    <Icon name={entry.icon} size={16} /><span>{names[entry.to] ? t(names[entry.to]!, entry.title) : entry.title}</span>
  </Link>;
  return <nav className="ts-settings-navigation" aria-label={t('settings.sections', 'Settings sections')}>
    <Link to={SETTINGS_OVERVIEW.to} className="ts-settings-nav-link ts-settings-nav-overview"
      aria-current={pathname === SETTINGS_OVERVIEW.to ? 'page' : undefined}>
      <Icon name={SETTINGS_OVERVIEW.icon} size={16} /><span>{SETTINGS_OVERVIEW.title}</span>
    </Link>
    {SETTINGS_GROUPS.map(group => <section key={group.label}>
      <p className="ts-settings-nav-label">{group.label}</p>
      {group.entries.filter(entry => mode === 'advanced' || isBasicSettingsPath(entry.to)).map(link)}
    </section>)}
    {mode === 'basic' ? <details className="ts-settings-nav-extra" open={extra.some(entry => entry.to === pathname) || undefined}>
      <summary>More settings</summary>{extra.map(link)}
    </details> : null}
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
    if (path === '/settings' && history.state?.settingsDirectory) return;
    if (stage) stage.scrollTop = 0;
    surface.current?.focus({ preventScroll: true });
  }, [path]);
  return <div ref={surface} tabIndex={-1} className={'ts-settings-surface' + (path ? '' : ' ts-settings-standalone')}>
    {entry ? <div className="ts-settings-route">
      <Link to="/settings" className="ts-settings-back" onClick={event => {
        if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || !history.state?.settingsFromDirectory) return;
        event.preventDefault();
        history.back();
      }}><Icon name="chevron-left" size={16} />Back to settings</Link>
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
  title: string; summary?: string; actions?: ReactNode; children: ReactNode;
  links?: readonly { id: string; name: string }[];
}) {
  const page = useRef<HTMLElement>(null);
  const mode = useSettingsPresentation();
  function openSection(id: string) {
    const heading = page.current?.querySelector<HTMLElement>('#setting-' + id);
    const disclosure = heading?.closest<HTMLDetailsElement>('details.ts-settings-disclosure');
    if (disclosure) disclosure.open = true;
    heading?.focus({ preventScroll: true });
    heading?.scrollIntoView?.({ block: 'start' });
  }
  useEffect(() => {
    const hash = () => {
      const match = /^#setting-([a-z0-9-]+)$/.exec(window.location.hash);
      if (match?.[1]) openSection(match[1]);
    };
    hash();
    window.addEventListener('hashchange', hash);
    return () => window.removeEventListener('hashchange', hash);
  }, []);
  return <section ref={page} className="tb-page ts-settings-page">
    <header className="tb-page-head ts-settings-heading">
      <div><h1 className="tb-title">{title}</h1>{summary ? <p className="tb-lede">{summary}</p> : null}</div>
      {actions ? <div className="ts-settings-heading-actions">{actions}</div> : null}
    </header>
    {links?.length && mode === 'advanced' ? <nav className="ts-settings-jump" aria-label={'On this page: ' + title}>
      {links.map(({ id, name }) => <button key={id} type="button" className="ui-button ui-button--quiet"
        onClick={() => openSection(id)}>{name}</button>)}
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
