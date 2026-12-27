import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { adminRoute, allowed, platformAdminApi as api, type AdminRecord, type AdminSection, type DetailSection,
  type ListSection, type PlatformAssignment, type PlatformIdentity } from '../platform/platformAdminApi';
import { Icon } from '../ui/Icon';
import { useSettingsPresentation, type SettingsPresentation } from '../features/settings/presentation';
import { AdminAnnouncements } from '../features/account-surfaces/Announcements';
import mark from '../../assets/trycord-assets/app/favicon.svg';
import { Link } from '../ui/Link';
import { Dialog } from '../ui/overlays';
import { Button, Card, Notice } from '../ui/primitives';
import { DateLabel, LoadState, PageLink, readable, useRead } from './PageDirectory';
import { AdminPublicPages } from './AdminPublicPages';
import { AdminSystemMonitor } from './AdminSystemMonitor';
import { AdminConfiguration, configurationAreaDestination } from './AdminConfiguration';
import { navigate } from '../platform/router';
import { AdminAccountApproval } from './AdminAccountApproval';
import { AdminAccountEnforcement } from './AdminAccountEnforcement';
import { AdminDatabaseTools } from './AdminDatabaseTools';
import { OverviewSections, StatusBreakdown, useOverviewSections, type OverviewSection } from './AdminOverviewTools';
import { AdminDataRequests } from './AdminDataRequests';
import { AdminCredentials } from './AdminCredentials';
import { AdminFederatedReports, AdminFederation } from './AdminFederation';
import { AdminCommunityEnforcement, AdminDiagnostics } from './AdminCompatibility';
import { AdminMailSettings } from './AdminMailSettings';
import { AdminVoiceSettings } from './AdminVoiceSettings';
import { IncidentConsole } from './IncidentConsole';
import { StaffSupportDesk } from '../features/support/SupportDesk';
import './platform-admin.css';

const sections = [
  { id: 'overview', name: 'Instance overview', icon: 'home', permission: 'platform.admin', group: 'Workspace', summary: 'Manage the services, settings, and pages that run this instance.' },
  { id: 'trust', name: 'Trust & Safety overview', icon: 'shield', permission: 'platform.overview', group: 'Trust desk', summary: 'Triage reports and find the records your platform role lets you review.' },
  { id: 'support', name: 'Support tickets', icon: 'message', permission: 'platform.support.view', group: 'Trust desk', summary: 'Read and respond to private requests sent to this instance.' },
  { id: 'reports', name: 'Reports', icon: 'flag', permission: 'platform.reports.view', group: 'Investigations', summary: 'Review submitted reports and their linked cases.' },
  { id: 'federated-reports', name: 'Federated reports', icon: 'globe', permission: null, group: 'Investigations', summary: 'Review reports relayed between instances and their delivery state.' },
  { id: 'cases', name: 'Cases', icon: 'layers', permission: 'platform.cases.view', group: 'Investigations', summary: 'Track investigations, review decisions, and staff notes.' },
  { id: 'appeals', name: 'Appeals', icon: 'message', permission: 'platform.appeals.view', group: 'Investigations', summary: 'Review requests to reconsider moderation decisions.' },
  { id: 'audit', name: 'Audit log', icon: 'clock', permission: 'platform.audit.view', group: 'Records', summary: 'Review instance activity and verify the audit chain.' },
  { id: 'users', name: 'People', icon: 'user', permission: 'platform.users.view', group: 'Records', summary: 'Find accounts and review their instance records.' },
  { id: 'communities', name: 'Communities', icon: 'users', permission: 'platform.communities.view', group: 'Records', summary: 'Review community membership totals and enforcement status.' },
  { id: 'approvals', name: 'Approvals', icon: 'check', permission: 'platform.approvals.manage', group: 'Access', summary: 'Review registrations that need administrator approval.' },
  { id: 'gdpr', name: 'Data requests', icon: 'lock', permission: 'platform.gdpr.manage', group: 'Records', summary: 'Review account data and privacy requests.' },
  { id: 'roles', name: 'Platform roles', icon: 'shield', permission: 'platform.admin', group: 'Access', summary: 'See who holds instance privileges and what each role can do.' },
  { id: 'credentials', name: 'Service credentials', icon: 'lock', permission: 'platform.admin', group: 'Infrastructure', summary: 'Add or rotate saved credentials for mail, storage, and voice without revealing them.' },
  { id: 'settings', name: 'Configuration Centre', icon: 'settings', permission: 'platform.admin', group: 'Configuration', summary: 'Edit instance settings, see what the host controls, and check what needs a restart.' },
  { id: 'federation', name: 'Instance federation', icon: 'globe', permission: 'platform.admin', group: 'Infrastructure', summary: 'Link Trycord peers and manage how signed events are exchanged.' },
  { id: 'system-monitor', name: 'System Monitor', icon: 'activity', permission: 'platform.admin', group: 'Infrastructure', summary: 'Whole host CPU, memory, storage, network, temperatures and Minecraft service.' },
  { id: 'observatory', name: 'Observatory', icon: 'activity', permission: 'platform.admin', group: 'Infrastructure', summary: 'Live resource graphs, worker budgets, and backend performance.' },
  { id: 'diagnostics', name: 'Diagnostics', icon: 'activity', permission: 'platform.admin', group: 'Infrastructure', summary: 'Inspect the instance runtime and deployment checks.' },
  { id: 'database', name: 'Database', icon: 'database', permission: 'platform.admin', group: 'Infrastructure', summary: 'Check the active database connection and available host backups.' },
  { id: 'mail', name: 'Mail', icon: 'mail', permission: 'platform.admin', group: 'Infrastructure', summary: 'Inspect the instance’s mail configuration and validation.' },
  { id: 'voice', name: 'Voice infrastructure', icon: 'mic', permission: 'platform.admin', group: 'Infrastructure', summary: 'Review the configuration used for voice services.' },
  { id: 'incidents', name: 'Operational notices', icon: 'activity', permission: 'platform.admin', group: 'Publishing', summary: 'Maintain incidents and notices shown on the public status timeline.' },
  { id: 'pages', name: 'Public pages', icon: 'book', permission: 'platform.admin', group: 'Publishing', summary: 'Review drafts and publish the pages visitors see.' },
  { id: 'announcements', name: 'Announcements', icon: 'bell', permission: 'platform.admin', group: 'Publishing', summary: 'Post and manage notices shown inside Trycord.' },
] as const;
const workspaces = [
  { id: 'instance', label: 'Instance Admin', home: 'overview', icon: 'settings', groups: ['Workspace', 'Configuration', 'Infrastructure', 'Access', 'Publishing'] },
  { id: 'trust', label: 'Trust & Safety', home: 'trust', icon: 'shield', groups: ['Trust desk', 'Investigations', 'Records'] },
] as const;
type AdminWorkspace = typeof workspaces[number];
type AdminDestination = (typeof sections)[number];
type ConsoleSection = AdminSection | 'trust' | 'credentials' | 'support' | 'diagnostics' | 'federated-reports';
const consoleRoute = (section: ConsoleSection) =>
  section === 'trust' || section === 'credentials' || section === 'support' || section === 'diagnostics' || section === 'federated-reports' ? '/admin/' + section : adminRoute(section);
const workspaceOf = (entry?: AdminDestination) =>
  workspaces.find(area => entry && (area.groups as readonly string[]).includes(entry.group)) || workspaces[0];
function hasWorkspace(identity: PlatformIdentity, area: AdminWorkspace) {
  return sections.some(entry => workspaceOf(entry) === area && (entry.permission == null || allowed(identity, entry.permission)));
}
function canOpen(identity: PlatformIdentity, entry: AdminDestination) {
  if (entry.id === 'trust' || entry.id === 'overview') return hasWorkspace(identity, workspaceOf(entry));
  if (entry.id === 'credentials' && identity.capabilities?.serviceCredentials !== true) return false;
  return entry.permission == null || allowed(identity, entry.permission);
}
type AdminListView = { query: string; filter: string; offset: number; showMore: boolean };
type AdminListMemory = Partial<Record<ListSection, AdminListView>>;
const defaultListView: AdminListView = { query: '', filter: '', offset: 0, showMore: false };

const listSections: readonly ListSection[] = ['users', 'communities', 'reports', 'cases', 'appeals', 'audit', 'gdpr'];
const detailSections: readonly DetailSection[] = ['users', 'communities', 'reports', 'cases', 'appeals'];
const caseStatuses = ['OPEN', 'UNDER_REVIEW', 'ASSIGNED', 'ESCALATED', 'RESOLVED', 'DISMISSED'];
const statuses: Partial<Record<ListSection, string[]>> = {
  users: ['CLEAR', 'RESTRICTED', 'SUSPENDED', 'BANNED'],
  communities: ['ENFORCED'],
  reports: caseStatuses,
  cases: caseStatuses,
  appeals: ['OPEN', 'UNDER_REVIEW', 'APPROVED', 'DENIED'],
};
const searchable: Partial<Record<ListSection, string>> = { users: 'Name or ID', communities: 'Name or ID', reports: 'Report or reporter', cases: 'Title or ID', audit: 'Action code' };
const titles: Record<ListSection, string[]> = {
  users: ['displayName', 'username'], communities: ['name'], reports: ['reason'], cases: ['title'],
  appeals: ['userDisplay', 'userName', 'reason'], audit: ['action'], gdpr: ['username', 'requestType'],
};
function field(row: unknown, key: string): unknown { return row && typeof row === 'object' ? (row as Record<string, unknown>)[key] : undefined; }
function str(row: unknown, ...keys: string[]): string {
  for (const key of keys) {
    const value = field(row, key);
    if (typeof value === 'string' && value.trim()) return value;
    if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  }
  return '';
}
function list(row: unknown, key: string): AdminRecord[] {
  const value = field(row, key);
  return Array.isArray(value) ? value.filter(v => v && typeof v === 'object' && typeof v.id === 'string') : [];
}
function words(value: string) { return value.replaceAll('_', ' ').toLowerCase().replace(/^./, c => c.toUpperCase()); }
function itemTitle(section: ListSection, row: AdminRecord) { return str(row, ...titles[section]) || row.id; }

const MOBILE_ADMIN_QUERY = '(max-width: 899px)';
function subscribeAdminViewport(callback: () => void) {
  const viewport = globalThis.matchMedia?.(MOBILE_ADMIN_QUERY);
  viewport?.addEventListener?.('change', callback);
  return () => viewport?.removeEventListener?.('change', callback);
}
const isMobileAdmin = () => globalThis.matchMedia?.(MOBILE_ADMIN_QUERY).matches ?? false;
const serverAdminViewport = () => false;

const FEATURES_ROUTE = '/admin/settings?area=features';
type ToolItem = { id: string; name: string; icon: string; summary: string; to: string };
const toolCategories = [
  { id: 'overview', name: 'Overview', icon: 'home', workspace: 'instance', tools: ['overview'] },
  { id: 'features', name: 'Features', icon: 'settings', workspace: 'instance', tools: ['feature-availability', 'settings'] },
  { id: 'access', name: 'People & access', icon: 'users', workspace: 'instance', tools: ['approvals', 'roles'] },
  { id: 'communications', name: 'Communications', icon: 'message', workspace: 'instance', tools: ['voice', 'mail', 'announcements', 'pages'] },
  { id: 'infrastructure', name: 'Infrastructure', icon: 'database', workspace: 'instance', tools: ['system-monitor', 'observatory', 'diagnostics', 'database', 'credentials', 'federation', 'incidents'] },
  { id: 'overview', name: 'Overview', icon: 'home', workspace: 'trust', tools: ['trust'] },
  { id: 'safety', name: 'People & safety', icon: 'shield', workspace: 'trust', tools: ['users', 'communities', 'reports', 'federated-reports', 'cases', 'appeals'] },
  { id: 'records', name: 'Support & records', icon: 'book', workspace: 'trust', tools: ['support', 'gdpr', 'audit'] },
] as const;
type ToolCategory = { id: string; name: string; icon: string; items: ToolItem[] };

function availableToolCategories(identity: PlatformIdentity, area: AdminWorkspace): ToolCategory[] {
  return toolCategories.filter(category => category.workspace === area.id).flatMap(category => {
    const items = category.tools.flatMap((id): ToolItem[] => {
      if (id === 'feature-availability') return allowed(identity, 'platform.admin') ? [{
        id, name: 'Features and availability', icon: 'settings',
        summary: 'Activities and instance feature switches', to: FEATURES_ROUTE,
      }] : [];
      const section = sections.find(entry => entry.id === id);
      return section && canOpen(identity, section) ? [{ ...section, to: consoleRoute(section.id) }] : [];
    });
    return items.length ? [{ ...category, items }] : [];
  });
}

function toolsRoute(area: AdminWorkspace, category: string) {
  return consoleRoute(area.home) + '?tools=' + category;
}

function readAdminSearch() {
  return globalThis.location?.search || '';
}

function useAdminSearch() {
  const [value, setValue] = useState(readAdminSearch);
  useEffect(() => {
    const sync = () => setValue(readAdminSearch());
    window.addEventListener('trycord:navigate', sync);
    window.addEventListener('popstate', sync);
    return () => {
      window.removeEventListener('trycord:navigate', sync);
      window.removeEventListener('popstate', sync);
    };
  }, []);
  return value;
}

function WorkspaceBar({ identity, area }: { identity: PlatformIdentity | null; area: AdminWorkspace }) {
  return <header className="ta-command-bar"><div className="ta-command-inner">
    <Link to="/home" className="ta-back-app" aria-label="Back to Trycord">
      <Icon name="arrow-left" size={16} /><img src={mark} width={26} height={26} alt="" /><span>Trycord</span>
    </Link>
    {identity ? <nav className="ta-workspaces" aria-label="Administration workspaces">
      {workspaces.filter(workspace => hasWorkspace(identity, workspace)).map(workspace =>
        <Link className="ta-workspace" key={workspace.id} to={consoleRoute(workspace.home)}
          aria-current={area === workspace ? 'true' : undefined}>
          <Icon name={workspace.icon} size={16} /><span>{workspace.label}</span>
        </Link>)}
    </nav> : null}
    <Link to="/status" className="ta-status-link" aria-label="Service status"><Icon name="activity" size={17} /><span>Status</span></Link>
  </div></header>;
}

function ToolIndex({ area, current, categories, mobile, mobileCategory, basic }: {
  area: AdminWorkspace; current: string; categories: ToolCategory[]; mobile: boolean; mobileCategory?: ToolCategory; basic: boolean;
}) {
  const [query, setQuery] = useState('');
  const tokens = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  const filtered = categories.flatMap(category => {
    const items = category.items.filter(item => {
      const haystack = [category.name, item.name, item.summary].join(' ').toLocaleLowerCase();
      return tokens.every(token => haystack.includes(token));
    });
    return items.length ? [{ ...category, items }] : [];
  });
  const renderLinks = (items: ToolItem[], detail = false) => <ul>{items.map(entry =>
    <li key={entry.id}><Link to={entry.to} data-observatory-native={entry.id === 'observatory' ? 'true' : undefined} aria-label={entry.name} aria-current={entry.id === current ? 'page' : undefined}>
      <Icon name={entry.icon} size={17} />
      <span><strong>{entry.name}</strong>{detail ? <small>{entry.summary}</small> : null}</span>
      <Icon name="chevron-right" size={14} />
    </Link></li>)}</ul>;

  return <nav className="ta-tool-index" aria-label="Administration sections">
    <div className="ta-tools-search">
      <label htmlFor="ta-tools-search">Find an admin tool</label>
      <input id="ta-tools-search" className="ui-input" type="search" value={query} placeholder="Search tools"
        onChange={event => setQuery(event.currentTarget.value)}
        onKeyDown={event => { if (event.key === 'Escape' && query) { event.preventDefault(); setQuery(''); } }} />
    </div>
    {!filtered.length ? <p role="status" className="ta-tools-empty">No tools match your search.</p> : null}
    {!mobile ? <div className="ta-tools-desktop">
      {filtered.map(group => <section key={group.id} className="ta-tool-group" aria-label={group.name}>
        <h3>{group.name}</h3>{renderLinks(group.items)}
      </section>)}
    </div> : <div className="ta-tools-mobile">
      {tokens.length ? <section className="ta-tool-group" aria-label="Matching tools">{renderLinks(filtered.flatMap(category => category.items), true)}</section>
        : mobileCategory ? <section className="ta-tool-group" aria-label={mobileCategory.name}>{renderLinks(mobileCategory.items, true)}</section>
          : <ul className="ta-category-list">
            {categories.some(group => group.items.some(entry => entry.id === 'system-monitor')) ? <li><Link to={adminRoute('system-monitor')}><Icon name="activity" size={19} /><strong>System Monitor</strong><Icon name="chevron-right" size={16} /></Link></li> : null}
            {categories.some(group => group.items.some(entry => entry.id === 'observatory')) ? <li>
              <Link to={adminRoute('observatory')} data-observatory-native-quick="true"><Icon name="activity" size={19} /><strong>Observatory</strong><Icon name="chevron-right" size={16} /></Link>
            </li> : null}
            {categories.map(group => <li key={group.id}><Link to={toolsRoute(area, group.id)}>
              <Icon name={group.icon} size={19} /><strong>{group.name}</strong>
              <Icon name="chevron-right" size={16} />
            </Link></li>)}
          </ul>}
    </div>}
    {basic && !mobileCategory && !tokens.length ? <p className="ta-tool-foot"><PageLink to="/settings/appearance#setting-settings-view">Change settings view in Appearance</PageLink></p> : null}
  </nav>;
}

export function PlatformAdmin({ section, item }: { section?: string; item?: string }) {
  const access = useRead(api.identity, []);
  const presentation = useSettingsPresentation();
  const storedLists = useRef<{ owner: string; views: AdminListMemory } | null>(null);
  const search = useAdminSearch();
  const params = new URLSearchParams(search);
  const tools = params.get('tools');
  const settingsArea = params.get('area');
  const mobile = useSyncExternalStore(subscribeAdminViewport, isMobileAdmin, serverAdminViewport);
  const route = (section || 'overview') + '/' + (item || '') + '/' + search;
  const previous = useRef(route);
  const main = useRef<HTMLElement>(null);
  const defaultSection = access.data && !hasWorkspace(access.data, workspaces[0]) &&
    hasWorkspace(access.data, workspaces[1]) ? 'trust' : 'overview';
  const canonicalEditor = section === 'settings' && !item && access.data && allowed(access.data, 'platform.admin')
    ? configurationAreaDestination(settingsArea)
    : null;
  useEffect(() => {
    if (canonicalEditor) navigate(canonicalEditor, { replace: true });
  }, [canonicalEditor]);
  const selected: AdminDestination | undefined = sections.find(entry => entry.id === (section || defaultSection));
  const area = workspaceOf(selected);
  const ready = access.data && selected && canOpen(access.data, selected);
  if (!access.data) storedLists.current = null;
  else if (storedLists.current?.owner !== access.data.userId) {
    storedLists.current = { owner: access.data.userId, views: {} };
  }
  const landing = selected?.id === area.home;
  const categories = access.data ? availableToolCategories(access.data, area) : [];
  const mobileOverview = mobile && landing && tools === 'overview';
  const mobileDirectory = Boolean(ready && mobile && landing && !mobileOverview);
  const mobileCategory = mobileDirectory && tools && tools !== 'overview' ? categories.find(category => category.id === tools) : undefined;
  const currentTool = selected?.id === 'settings' && ['features', 'activities'].includes(settingsArea ?? '')
    ? 'feature-availability' : selected?.id || '';
  const currentCategory = categories.find(category => category.id !== 'overview' && category.items.some(entry => entry.id === currentTool));
  useEffect(() => {
    if (previous.current === route) return;
    previous.current = route;
    const mobileHeading = mobileDirectory ? document.getElementById(mobileCategory ? 'admin-mobile-category' : 'admin-tools') : null;
    (mobileHeading || main.current)?.focus({ preventScroll: true });
    if (window.scrollY > 0) window.scrollTo({ top: 0, behavior: 'instant' });
  }, [route, mobileDirectory, mobileCategory]);
  const showTools = Boolean(ready && (!mobile || mobileDirectory));
  const mobileMainId = mobileCategory ? 'admin-mobile-category' : 'admin-tools';
  return <div className="ta-console" data-workspace={area.id} data-landing={landing} data-focused={Boolean(ready && !landing)} data-mobile-category={Boolean(mobileCategory)}>
    <a className="ta-skip" href={mobileDirectory ? '#' + mobileMainId : '#admin-main'} onClick={(event) => {
      const target = mobileDirectory ? document.getElementById(mobileMainId) : main.current;
      if (!target) return;
      event.preventDefault();
      target.focus({ preventScroll: true });
      target.scrollIntoView?.({ block: 'start' });
    }}>Skip to administration content</a>
    <WorkspaceBar identity={access.data} area={area} />
    <div className="ta-frame" data-tool-rail={showTools}>
      {showTools && access.data ? <aside className="ta-tool-rail" role={mobileDirectory ? 'main' : undefined}
        aria-labelledby={mobileCategory ? 'admin-mobile-category' : 'admin-tools'}>
        {mobileCategory ? <header className="ta-mobile-section-head">
          <Link to={consoleRoute(area.home)}><Icon name="arrow-left" size={16} />All admin tools</Link>
          <h1 id="admin-mobile-category" tabIndex={-1}>{mobileCategory.name}</h1>
        </header> : null}
        {mobileCategory ? null : mobileDirectory
          ? <h1 id="admin-tools" tabIndex={-1}>{area.label}</h1>
          : <h2 id="admin-tools" tabIndex={-1}>{area.id === 'trust' ? 'Moderation tools' : 'Operator tools'}</h2>}
        <ToolIndex key={area.id + '/' + (mobileCategory?.id || '')} area={area} current={currentTool} categories={categories}
          mobile={mobile} mobileCategory={mobileCategory} basic={area.id === 'instance' && presentation === 'basic'} />
      </aside> : null}
      {!mobileDirectory ? <main ref={main} className="ta-main" id="admin-main" tabIndex={-1} aria-labelledby="admin-title" data-section={selected?.id}>
        <div className="ta-page-context">
          {selected?.id === area.home ? (mobileOverview
            ? <Link to={consoleRoute(area.home)}><Icon name="arrow-left" size={15} />All admin tools</Link>
            : <span>{area.id === 'trust' ? 'Moderation desk' : 'Operator console'}</span>)
            : ready ? (mobile ? <Link to={currentCategory ? toolsRoute(area, currentCategory.id) : consoleRoute(area.home)}>
              <Icon name="arrow-left" size={15} />{currentCategory ? 'Back to ' + currentCategory.name : 'All admin tools'}
            </Link> : <Link to={consoleRoute(area.home)}><Icon name="arrow-left" size={15} />
              {area.id === 'trust' ? 'Back to Moderation desk' : 'Back to Instance overview'}</Link>) : <span>{area.label}</span>}
          {access.data ? <span className="ta-role-chip"><Icon name="shield" size={14} />{access.data.roleLabel}</span> : null}
        </div>
        <header className="ta-page-head">
          <h1 id="admin-title">{currentTool === 'feature-availability' ? 'Features and availability' : selected?.name || 'Administration'}</h1>
          <p className="ta-lede">{currentTool === 'feature-availability'
            ? 'Control which features and game modes this instance offers.'
            : selected?.summary || 'Manage this Trycord instance.'}</p>
        </header>
        <div className="ta-content">
          <LoadState waiting={access.waiting ? 'Checking platform access…' : false} error={access.error} retry={access.retry} />
          {access.data && selected && !ready ? <Notice tone="bad">{selected.id === 'credentials' && allowed(access.data, 'platform.admin')
            ? 'Update the Trycord backend to enable Service credentials.'
            : 'Your platform role does not grant access to this section.'}</Notice> : null}
          {access.data && !selected ? <Notice tone="bad">This administration address does not exist in this client.</Notice> : null}
          {ready && canonicalEditor ? <LoadState waiting="Opening the dedicated editor…" /> : null}
          {ready && !canonicalEditor && access.data && selected && storedLists.current ? <AdminBody
            key={access.data.userId + '/' + selected.id + '/' + (item || '')}
            identity={access.data} section={selected.id} item={item} presentation={presentation} routeArea={settingsArea || ''} lists={storedLists.current.views} /> : null}
        </div>
      </main> : null}
    </div>
  </div>;
}

function AdminBody({ identity, section, item, lists, presentation, routeArea }: {
  identity: PlatformIdentity; section: ConsoleSection; item?: string; lists: AdminListMemory; presentation: SettingsPresentation; routeArea: string;
}) {
  if (section === 'federated-reports') return <AdminFederatedReports />;
  if (section === 'diagnostics') return <AdminDiagnostics />;
  if (section === 'federation') return <AdminFederation />;
  if (section === 'support') return <StaffSupportDesk canWrite={allowed(identity, 'platform.support.manage')} />;
  if (section === 'credentials') return <AdminCredentials item={item} />;
  if (section === 'pages') return <AdminPublicPages route={item} />;
  if (section === 'incidents') return <IncidentConsole item={item} />;
  if (item) {
    if (!detailSections.includes(section as DetailSection)) return <Notice tone="bad">This section does not have individual record pages.</Notice>;
    return <AdminDetail identity={identity} section={section as DetailSection} id={item} />;
  }
  if (section === 'gdpr') return <AdminDataRequests />;
  if (listSections.includes(section as ListSection)) return <AdminList identity={identity} section={section as ListSection} memory={lists} />;
  if (section === 'overview') return <InstanceOverview identity={identity} />;
  if (section === 'trust') return <TrustOverview identity={identity} />;
  if (section === 'announcements') return <AdminAnnouncements embedded />;
  if (section === 'system-monitor') return <AdminSystemMonitor />;
  if (section === 'observatory') return <AdminConfiguration routeArea="limits" basic={false} credentialsAvailable={false} observatory />;
  if (section === 'settings') return <AdminConfiguration routeArea={routeArea} basic={presentation === 'basic'} credentialsAvailable={identity.capabilities?.serviceCredentials === true} />;
  if (section === 'database') return <DatabaseView />;
  if (section === 'mail') return <AdminMailSettings credentialsAvailable={identity.capabilities?.serviceCredentials === true} />;
  if (section === 'voice') return <AdminVoiceSettings basic={presentation === 'basic'} credentialsAvailable={identity.capabilities?.serviceCredentials === true} />;
  if (section === 'approvals') return <Approvals />;
  return <PlatformRoles identity={identity} />;
}

function Definition({ entries }: { entries: [string, ReactNode][] }) {
  return <dl className="ta-facts">{entries.map(([key, value]) => <div key={key}><dt>{key}</dt><dd>{value ?? '—'}</dd></div>)}</dl>;
}

function RecordList({ rows, section }: { rows: AdminRecord[]; section: ListSection }) {
  if (!rows.length) return null;
  const detail = detailSections.includes(section as DetailSection);
  return <ul className="ta-record-list">
    {rows.map(row => {
      const primary = itemTitle(section, row);
      const state = str(row, 'status', 'enforcement', 'enforcementState');
      const context = str(row, 'targetType', 'target_type', 'category', 'actorName', 'actor_name', 'requestType');
      const time = str(row, 'createdAt', 'created_at', 'requestedAt', 'updated_at');
      const tone = ['OPEN', 'UNDER_REVIEW', 'ASSIGNED', 'ESCALATED', 'INVESTIGATING'].includes(state.toUpperCase()) ? 'pending'
        : ['BANNED', 'SUSPENDED', 'REMOVED', 'DENIED'].includes(state.toUpperCase()) ? 'attention'
          : ['RESOLVED', 'APPROVED', 'CLEAR'].includes(state.toUpperCase()) ? 'done' : 'neutral';
      const subline = section === 'users' && str(row, 'username') && primary !== str(row, 'username')
        ? '@' + str(row, 'username') : context && words(context);
      const content = <>
        <span className="ta-record-icon"><Icon name={sections.find(entry => entry.id === section)?.icon || 'book'} size={17} /></span>
        <span className="ta-record-label"><strong>{primary}</strong>
          {subline ? <span>{subline}</span> : null}
          {section === 'audit' && str(row, 'reason') ? <span className="ta-text">{str(row, 'reason')}</span> : null}
        </span>
        <span className="ta-record-meta">{state ? <span className="ta-state" data-tone={tone}>{words(state)}</span> : null}
          <DateLabel value={time} /></span>
        {detail ? <Icon name="chevron-right" size={14} /> : null}
      </>;
      return <li key={row.id}>{detail
        ? <Link className="ta-record" to={adminRoute(section, row.id)} aria-label={primary}>{content}</Link>
        : <div className="ta-record">{content}</div>}</li>;
    })}
  </ul>;
}

const queueCards = [
  ['openReports', 'Open reports', 'reports', 'flag', 'Review submitted reports'],
  ['openCases', 'Open cases', 'cases', 'layers', 'Continue investigations'],
  ['openAppeals', 'Open appeals', 'appeals', 'message', 'Review pending decisions'],
] as const;
function InstanceOverview({ identity }: { identity: PlatformIdentity }) {
  const mayReadStatus = allowed(identity, 'platform.admin');
  const snapshot = useRead(async signal => {
    if (!mayReadStatus) return null;
    const [config, database, mail] = await Promise.allSettled([api.configurationStatus(signal), api.database(signal), api.mail(signal)]);
    return {
      config: config.status === 'fulfilled' ? config.value : null,
      database: database.status === 'fulfilled' ? database.value : null,
      mail: mail.status === 'fulfilled' ? mail.value : null,
      checkedAt: new Date().toISOString(),
    };
  }, [mayReadStatus]);
  const data = snapshot.data;
  const pending = data?.config?.pendingRestart?.length;
  const connected = data?.database?.runtime?.connected;
  const mail = data?.mail;
  const operations = [
    { section: 'settings', title: 'Configuration', value: pending == null ? 'Not reported' : pending > 0
      ? pending + (pending === 1 ? ' change needs a restart' : ' changes need a restart') : 'No restart pending',
    detail: data?.config?.lastSavedAt ? <>Last saved <DateLabel value={data.config.lastSavedAt} /></> : 'Live settings and deployment overrides' },
    { section: 'database', title: 'Database', value: connected == null ? 'Not reported' : connected ? 'Connected' : 'Not connected',
      detail: data?.database?.dialect || 'Runtime and host backups' },
    { section: 'mail', title: 'Mail', value: !mail ? 'Not reported' : mail.current === 'disabled' ? 'Delivery off'
      : (mail.validation?.ok ?? mail.status.ready) ? 'Configuration valid' : 'Needs attention',
      detail: !mail || mail.current === 'disabled' ? 'Account verification and recovery email' : 'Delivery has not been tested here' },
  ] as const;
  return <div className="ta-operator-home">
    {mayReadStatus ? <section className="ta-runtime" aria-labelledby="admin-runtime">
      <div className="ta-panel-head">
        <div><h2 id="admin-runtime">Instance status</h2>
          {data ? <small>Checked <time dateTime={data.checkedAt}>{new Date(data.checkedAt).toLocaleString()}</time></small> : null}
        </div>
        <Button tone="quiet" type="button" disabled={snapshot.waiting} onClick={snapshot.retry}>Refresh status</Button>
      </div>
      <LoadState waiting={snapshot.waiting && 'Reading instance status…'} error={snapshot.error} retry={snapshot.retry} />
      {data && !data.config && !data.database && !data.mail ? <Notice tone="bad">No status was reported.</Notice> : null}
      <dl className="ta-runtime-readings">
        {operations.filter(({ section }) => canOpen(identity, sections.find(entry => entry.id === section)!))
          .map(row => <div key={row.section}><dt>{row.title}</dt><dd>
            <strong>{snapshot.waiting ? 'Checking…' : row.value}</strong><small>{row.detail}</small>
          </dd></div>)}
      </dl>
    </section> : null}
  </div>;
}

function TrustOverview({ identity }: { identity: PlatformIdentity }) {
  const preference = useOverviewSections(identity.userId);
  const mayReadOverview = allowed(identity, 'platform.overview');
  const data = useRead(signal => mayReadOverview ? api.overview(signal) : Promise.resolve(null), [mayReadOverview]);
  const queues = queueCards.filter(([, , section]) => canOpen(identity, sections.find(entry => entry.id === section)!));
  const available: OverviewSection[] = [
    ...(queues.length ? ['queue'] as const : []),
    ...(allowed(identity, 'platform.reports.view') ? ['reports'] as const : []),
    ...(allowed(identity, 'platform.appeals.view') ? ['appeals'] as const : []),
    ...(allowed(identity, 'platform.audit.view') && mayReadOverview ? ['audit'] as const : []),
  ];
  const audit = available.includes('audit') && preference.shown.includes('audit') ? data.data?.recentAudit : undefined;
  const support = sections.find(entry => entry.id === 'support')!;
  const federated = sections.find(entry => entry.id === 'federated-reports')!;
  return <><OverviewSections available={available} {...preference} /><div className="ta-trust-home">
    <section className="ta-intake" aria-labelledby="admin-queues">
      <div className="ta-panel-head"><div><h2 id="admin-queues">Needs review</h2><small>Moderation queues</small></div></div>
      {mayReadOverview ? <LoadState waiting={data.waiting} error={data.error} retry={data.retry} /> : null}
      {queues.length && preference.shown.includes('queue') ? <ul className="ta-intake-rows">{queues.map(([key, label, section, glyph, hint]) =>
        <li key={key}><Link to={adminRoute(section)}>
          <Icon name={glyph} size={19} /><span><strong>{label}</strong><small>{hint}</small></span>
          {typeof data.data?.[key] === 'number' ? <b data-empty={data.data[key] === 0 || undefined}>{data.data[key].toLocaleString()}</b> : null}
          <Icon name="chevron-right" size={15} />
        </Link></li>)}</ul> : <p className="ta-body-copy">{queues.length ? 'Queue summary hidden on this device. Open a queue below.' : 'Your role does not have access to the moderation queues.'}</p>}
      {queues.length && !preference.shown.includes('queue') ? <ul className="ta-intake-rows">{queues.map(([, label, section, glyph]) =>
        <li key={section}><Link to={adminRoute(section)}><Icon name={glyph} size={19} /><strong>{label}</strong><Icon name="chevron-right" size={15} /></Link></li>)}</ul> : null}
      {canOpen(identity, federated) || canOpen(identity, support) ? <ul className="ta-intake-rows ta-intake-secondary">
        {canOpen(identity, federated) ? <li><Link to={consoleRoute('federated-reports')}>
          <Icon name="globe" size={18} /><span><strong>Federated reports</strong><small>Reports relayed between instances.</small></span>
          <Icon name="chevron-right" size={15} />
        </Link></li> : null}
        {canOpen(identity, support) ? <li><Link to={consoleRoute('support')}>
          <Icon name="message" size={18} /><span><strong>Support tickets</strong><small>Private requests. Enforcement appeals go in Appeals.</small></span>
          <Icon name="chevron-right" size={15} />
        </Link></li> : null}
      </ul> : null}
    </section>
    <div className="ta-trust-records">
      {(['reports', 'appeals'] as const).filter(key => available.includes(key) && preference.shown.includes(key))
        .map(key => <StatusBreakdown key={key} section={key} />)}
      {audit ? <section aria-labelledby="admin-activity"><h2 id="admin-activity">Recent audit activity</h2>
        {audit.length ? <RecordList rows={audit} section="audit" /> : <LoadState empty="No audit activity yet." />}
      </section> : null}
    </div>
  </div></>;
}

function AdminList({ identity, section, memory }: { identity: PlatformIdentity; section: ListSection; memory: AdminListMemory }) {
  const [applied, setApplied] = useState(() => memory[section] || defaultListView);
  const [query, setQuery] = useState(applied.query);
  const [filter, setFilter] = useState(applied.filter);
  const showMore = applied.showMore;
  function apply(next: AdminListView) {
    // Keep moderation search text in the current console, not in shareable URLs or storage.
    memory[section] = next;
    setApplied(next);
  }
  const pagination = section === 'cases' || section === 'reports';
  const limit = showMore ? 100 : 25;
  const resource = useRead(signal => api.list(section, { limit,
    ...(applied.query ? { [section === 'audit' ? 'action' : 'q']: applied.query } : {}),
    ...(applied.filter ? { [section === 'users' || section === 'communities' ? 'state' : 'status']: applied.filter } : {}),
    ...(pagination ? { offset: applied.offset } : {}),
  }, signal), [section, limit, applied]);
  const filterOptions = statuses[section];
  return <section className="ta-register" aria-labelledby="ta-results">
    <header className="ta-panel-head"><h2 id="ta-results">Results</h2></header>
    {searchable[section] || filterOptions ? <form aria-label="Filter records" className="ta-filter-form ta-register-tools" onSubmit={(event) => {
      event.preventDefault();
      const clean = query.trim();
      setQuery(clean);
      apply({ ...applied, query: clean, filter, offset: 0 });
    }}>
      {searchable[section] ? <label className="tp-field">{searchable[section]}<input className="ui-input"
        value={query} maxLength={100} onChange={event => setQuery(event.target.value)} /></label> : null}
      {filterOptions ? <label className="tp-field">State<select className="ui-input" value={filter}
        onChange={event => setFilter(event.target.value)}><option value="">All states</option>
        {filterOptions.map(value => <option key={value} value={value}>{words(value)}</option>)}</select></label> : null}
      <div className="ta-filter-actions">
        <Button type="submit">Apply filters</Button>
        {query || filter || applied.query || applied.filter ? <Button type="button" tone="quiet" onClick={() => {
          setQuery(''); setFilter(''); apply(defaultListView);
        }}>Reset filters</Button> : null}
      </div>
    </form> : null}
    {section === 'audit' && allowed(identity, 'platform.audit.verify') ? <VerifyAudit /> : null}
    <div className="ta-register-body">
      <LoadState waiting={resource.waiting} error={resource.error} retry={resource.retry}
        empty={resource.data?.length === 0 ? 'No matching records.' : undefined} />
      {resource.data ? <RecordList rows={resource.data} section={section} /> : null}
      {pagination ? <nav className="tp-pager" aria-label="Results pages">
        <Button tone="quiet" disabled={applied.offset === 0 || resource.waiting}
          onClick={() => apply({ ...applied, offset: Math.max(0, applied.offset - limit) })}>Previous</Button>
        <span>Page {applied.offset / limit + 1}</span>
        <Button tone="quiet" disabled={(resource.data?.length ?? 0) < limit || resource.waiting}
          onClick={() => apply({ ...applied, offset: applied.offset + limit })}>Next</Button>
      </nav> : null}
      {!pagination && !showMore && (resource.data?.length ?? 0) >= limit ? <Button tone="quiet" onClick={() => apply({ ...applied, showMore: true })}>Show up to 100</Button> : null}
      {!pagination && showMore && (resource.data?.length ?? 0) >= limit ? <p className="tp-meta">Showing the latest 100 matching records.</p> : null}
    </div>
  </section>;
}

function VerifyAudit() {
  const [event, setEvent] = useState<{ busy?: boolean; good?: boolean; message?: string }>({});
  async function verify() {
    setEvent({ busy: true });
    try {
      const result = await api.verifyAudit();
      setEvent({ good: result.valid,
        message: result.valid ? 'Verified ' + result.checked + ' chained entries, with ' + result.legacy + ' legacy entries.'
          : 'Integrity check failed' + (result.brokenAt ? ' at ' + result.brokenAt : '') + (result.reason ? ': ' + result.reason : '.') });
    } catch (error) { setEvent({ good: false, message: readable(error) }); }
  }
  return <Card title="Log integrity">
    <Button disabled={event.busy} onClick={() => void verify()}>{event.busy ? 'Verifying…' : 'Verify audit log'}</Button>
    {event.message ? <Notice tone={event.good ? 'good' : 'bad'}>{event.message}</Notice> : null}
  </Card>;
}

function AdminDetail({ identity, section, id }: { identity: PlatformIdentity; section: DetailSection; id: string }) {
  const result = useRead(signal => api.detail(section, id, signal), [section, id]);
  const [enforcementNotice, setEnforcementNotice] = useState<{ id: string; text: string } | null>(null);
  const response = result.data;
  const row = section === 'users' ? field(response, 'user') : section === 'communities' ? field(response, 'server') : response;
  const label = str(row, ...titles[section]) || id;
  const content = str(row, 'description', 'summary');
  const current = str(row, 'status');
  const ownedCase = str(row, 'caseId');
  const detailEnforcement = field(section === 'users' ? row : response, 'enforcement');
  const manage = section === 'reports' ? 'platform.reports.manage'
    : section === 'cases' ? 'platform.cases.manage' : section === 'appeals' ? 'platform.appeals.decide' : '';
  const notePermission = section === 'users' ? 'platform.users.notes' : 'platform.cases.manage';
  const canDecide = section === 'appeals' && ['OPEN', 'UNDER_REVIEW'].includes(current) && allowed(identity, 'platform.appeals.decide');
  const canReview = !!manage && !!current && allowed(identity, manage) &&
    (section === 'reports' || section === 'cases' || (section === 'appeals' && canDecide));
  const canNote = section !== 'communities' && allowed(identity, notePermission);
  const otherAccount = section === 'users' && id !== identity.userId;
  const canApprove = otherAccount && allowed(identity, 'platform.approvals.manage') && field(row, 'approvedAt') === null && field(row, 'isBot') === false && detailEnforcement === null;
  const canEnforce = otherAccount && allowed(identity, 'platform.users.enforce');
  const canLift = otherAccount && !!str(detailEnforcement, 'state') && allowed(identity, 'platform.users.lift');
  const canAddEvidence = (section === 'reports' && !!ownedCase || section === 'cases') && allowed(identity, 'platform.cases.manage');
  const caseForRead = section === 'reports' && allowed(identity, 'platform.cases.view') ? field(response, 'case') : null;
  const targetSnapshot = section === 'reports' ? field(row, 'targetSnapshot') : null;
  const targetAccount = section === 'reports' ? field(row, 'targetUser') : null;
  const targetId = str(targetAccount, 'id');
  const evidence = section === 'cases' || caseForRead ? list(caseForRead || response, 'evidence') : [];
  const activeRestrictions = section === 'users' ? list(response, 'activeRestrictions') : [];
  const standing = section === 'users' ? field(response, 'repeatOffender') : null;
  const canModerateCommunity = section === 'communities' && (allowed(identity, 'platform.communities.enforce') || allowed(identity, 'platform.communities.restore'));
  const hasActions = canReview || canDecide || canNote || canEnforce || canLift || canModerateCommunity || canAddEvidence || canApprove;
  return <>
    <div className="ta-record-return"><PageLink to={adminRoute(section)}>Back to results</PageLink></div>
    {enforcementNotice?.id === id ? <p role="status">{enforcementNotice.text}</p> : null}
    <LoadState waiting={result.waiting} error={result.error} retry={result.retry} />
    {response ? <div className="ta-detail-layout" data-actions={hasActions}>
      <section className="ta-detail-summary" aria-labelledby="ta-record-title"><header><p>Record</p><h2 id="ta-record-title">{label}</h2></header>
        <Definition entries={[
          ['Record ID', id],
          ...([
            ['Username', str(row, 'username')], ['Joined', str(row, 'createdAt') && <DateLabel value={str(row, 'createdAt')} />], ['Owner', str(row, 'ownerDisplay', 'ownerName')],
            ['Members', str(row, 'memberCount')], ['Channels', str(row, 'channelCount')],
            ['Status', current && words(current)], ['Enforcement', words(str(detailEnforcement, 'state'))],
            ['Enforcement reason', str(detailEnforcement, 'reason')], ['Reporter', str(row, 'reporterDisplay', 'reporterName')],
            ['Assignee', str(row, 'assigneeDisplay', 'assigneeName') || str(field(row, 'assignee'), 'displayName', 'username')],
            ['Category', words(str(row, 'category'))], ['Severity', words(str(row, 'severity'))], ['Priority', words(str(row, 'priority'))],
            ['Reported target', words(str(row, 'targetType', 'target_type'))],
            ['Reason', str(row, 'reason')], ['Decision note', str(row, 'decisionNote', 'resolutionNote', 'resolution')],
            ['Recorded actions', str(standing, 'totalActions')], ['Active warnings', str(standing, 'activeWarnings')],
            ['Open reports', str(standing, 'openReports')],
          ] as [string, ReactNode][]).filter(([, value]) => value),
        ]} />
        {field(standing, 'flagged') === true ? <p className="tp-meta">Flagged for repeated actions or reports.</p> : null}
        {content ? <p className="ta-text">{content}</p> : null}
        {ownedCase && allowed(identity, 'platform.cases.view') ? <PageLink to={adminRoute('cases', ownedCase)}>Open linked case</PageLink> : null}
      </section>
      {hasActions ? <aside className="ta-detail-actions" aria-labelledby="ta-record-actions"><h2 id="ta-record-actions">Record actions</h2>
        {canModerateCommunity ? <AdminCommunityEnforcement id={id} label={label} response={response} identity={identity}
          onSaved={text => { setEnforcementNotice({ id, text }); result.retry(); }} /> : null}
        {canApprove ? <AdminAccountApproval key={'approve-' + id} id={id} label={label} canManage={canApprove}
          onSaved={text => { setEnforcementNotice({ id, text }); result.retry(); }} /> : null}
        {canEnforce || canLift ? <AdminAccountEnforcement key={id} id={id} label={label}
          canEnforce={canEnforce} canLift={canLift} onSaved={text => { setEnforcementNotice({ id, text }); result.retry(); }} /> : null}
        {canReview && (section === 'reports' || section === 'cases' || section === 'appeals')
          ? <ReviewForm key={current} section={section} id={id} status={current} onSave={result.retry} /> : null}
        {canDecide ? <AppealDecision id={id} onSave={result.retry} /> : null}
        {canAddEvidence && (section === 'reports' || section === 'cases') ? <EvidenceForm section={section} id={id} onSave={text => { setEnforcementNotice({ id, text }); result.retry(); }} /> : null}
        {canNote ? <NoteForm section={section} id={id} onSave={result.retry} /> : null}
      </aside> : null}
      <div className="ta-detail-activity">
      {targetSnapshot ? <ReportSnapshot type={str(row, 'targetType', 'target_type')} snapshot={targetSnapshot} /> : null}
      {targetId ? <Card title="Reported account">
        <p className="ta-text">{str(targetAccount, 'displayName', 'display_name', 'username')}</p>
        <p className="tp-meta">{words(str(targetAccount, 'enforcement_state'))}</p>
        {allowed(identity, 'platform.users.view') ? <PageLink to={adminRoute('users', targetId)}>Open account record</PageLink> : null}
      </Card> : null}
      {section === 'users' ? <FeatureRestrictions id={id} rows={activeRestrictions}
        canLift={otherAccount && allowed(identity, 'platform.users.lift')}
        onLift={text => { setEnforcementNotice({ id, text }); result.retry(); }} /> : null}
      {evidence.length ? <Card title="Evidence"><ul className="ta-history">
        {evidence.map(entry => <li key={entry.id}><strong>{words(str(entry, 'kind')) || 'Evidence'}</strong>
          {str(entry, 'content') ? <p className="ta-text">{str(entry, 'content')}</p> : null}
          {str(entry, 'referenceId') ? <p className="tp-meta">Reference: {str(entry, 'referenceId')}</p> : null}
          <p className="tp-meta">{str(entry, 'creatorName')} <DateLabel value={str(entry, 'createdAt')} /></p>
        </li>)}
      </ul></Card> : null}
      {(['actions', 'notes', 'events', 'audit'] as const).map(key => {
        const entries = [...list(response, key), ...list(caseForRead, key)];
        return entries.length ? <Card key={key} title={words(key)}><ul className="ta-history">
          {entries.map(entry => <li key={entry.id}><p className="ta-text">
            {str(entry, 'body', 'actionType', 'action_type', 'action', 'kind') || entry.id}
            {str(entry, 'reason', 'note') ? ' · ' + str(entry, 'reason', 'note') : ''}</p>
            <p className="tp-meta">{str(entry, 'actorName', 'actor_name', 'authorName')}{' '}
              <DateLabel value={str(entry, 'createdAt', 'created_at')} /></p></li>)}
        </ul></Card> : null;
      })}
      {(['reports', 'cases', 'appeals'] as const).map(key => {
        const entries = list(response, key);
        const destination = sections.find(entry => entry.id === key)!;
        return entries.length && canOpen(identity, destination) ? <Card title={words(key)} key={key}><RecordList rows={entries} section={key} /></Card> : null;
      })}
      </div>
    </div> : null}
  </>;
}

function useOperation(onSave: () => void) {
  const [state, set] = useState<{ pending?: boolean; problem?: string }>({});
  return { ...state, reset: () => set({}), run: async (operation: () => Promise<unknown>) => {
    if (state.pending) return;
    set({ pending: true });
    try { await operation(); set({}); onSave(); }
    catch (error) { set({ problem: readable(error) }); }
  } };
}

function ReportSnapshot({ type, snapshot }: { type: string; snapshot: unknown }) {
  const attachmentCount = field(snapshot, 'attachments');
  const message = type === 'message' || type === 'dm';
  const content = message ? str(snapshot, 'content') : type === 'user' ? str(snapshot, 'bio')
    : type === 'channel' ? str(snapshot, 'topic') : type === 'server' ? str(snapshot, 'description') : '';
  return <Card title="Reported snapshot">
    <Definition entries={[
      ['Type', words(type)], ['Name', str(snapshot, 'filename', 'name', 'displayName', 'display_name', 'username')],
      ['Author', str(snapshot, 'authorDisplay', 'authorName', 'author_name')], ['Channel', str(snapshot, 'channelName')],
      ['Community', str(snapshot, 'serverName', 'server_name')], ['Owner', str(snapshot, 'ownerName', 'owner_name')],
      ['File type', str(snapshot, 'mime')], ['Size in bytes', str(snapshot, 'size')],
      ['Attachments', Array.isArray(attachmentCount) ? attachmentCount.length : null],
    ].filter((entry): entry is [string, string | number] => typeof entry[0] === 'string' && entry[1] !== '' && entry[1] != null)} />
    {content ? <p className="ta-text">{content}</p> : null}
  </Card>;
}

function EvidenceForm({ section, id, onSave }: {
  section: 'reports' | 'cases'; id: string; onSave: (text: string) => void;
}) {
  const [content, setContent] = useState('');
  const operation = useOperation(() => { setContent(''); onSave('Evidence added.'); });
  return <Card title="Add evidence"><form className="ta-stack" onSubmit={event => {
    event.preventDefault();
    if (content.trim()) void operation.run(() => api.addEvidence(section, id, content.trim()));
  }}>
    <p className="tp-meta">Save a text snapshot to the case for staff review. Include only information relevant to this case.</p>
    <label className="tp-field">Evidence text<textarea className="ui-input" rows={4} maxLength={100000}
      value={content} onChange={event => setContent(event.target.value)} /></label>
    {operation.problem ? <Notice tone="bad">{operation.problem}</Notice> : null}
    <Button type="submit" disabled={operation.pending || !content.trim()}>{operation.pending ? 'Saving…' : 'Save evidence'}</Button>
  </form></Card>;
}

function FeatureRestrictions({ id, rows, canLift, onLift }: {
  id: string; rows: AdminRecord[]; canLift: boolean; onLift: (text: string) => void;
}) {
  const [chosen, setChosen] = useState<AdminRecord | null>(null);
  const [reason, setReason] = useState('');
  const operation = useOperation(() => { setChosen(null); setReason(''); onLift('Feature restriction lifted.'); });
  function close() { if (!operation.pending) { setChosen(null); setReason(''); } }
  return <Card title="Standing feature restrictions">
    {rows.length ? <ul className="ta-history">{rows.map(row => {
      const kind = words(str(row, 'kind')) || 'Feature restriction';
      const expiry = str(row, 'expiresAt', 'expires_at');
      return <li key={row.id}><strong>{kind}</strong>
        <p className="ta-text">{str(row, 'reason')}</p>
        {expiry ? <p className="tp-meta">Expires <DateLabel value={expiry} /></p> : null}
        {canLift ? <Button tone="quiet" type="button" onClick={() => { operation.reset(); setReason(''); setChosen(row); }}>Lift {kind.toLowerCase()}</Button> : null}
      </li>;
    })}</ul> : <p className="tp-meta">No standing feature restrictions.</p>}
    <Dialog open={!!chosen} title="Lift feature restriction?" onClose={close}
      description="This restores only the selected feature. Other restrictions and account enforcement remain in place.">
      {chosen ? <form className="ta-stack" onSubmit={event => {
        event.preventDefault();
        if (reason.trim()) void operation.run(() => api.liftRestriction(id, chosen.id, reason.trim()));
      }}>
        <p className="tp-meta">{words(str(chosen, 'kind'))}</p>
        <label className="tp-field">Reason for lifting<textarea className="ui-input" maxLength={2000}
          value={reason} onChange={event => setReason(event.target.value)} /></label>
        {operation.problem ? <Notice tone="bad">{operation.problem}</Notice> : null}
        <div className="ta-ops-actions"><Button type="button" tone="quiet" disabled={operation.pending} onClick={close}>Cancel</Button>
          <Button type="submit" disabled={operation.pending || !reason.trim()}>{operation.pending ? 'Lifting…' : 'Confirm lift'}</Button></div>
      </form> : null}
    </Dialog>
  </Card>;
}

function ReviewForm({ section, id, status, onSave }: {
  section: 'reports' | 'cases' | 'appeals'; id: string; status: string; onSave: () => void;
}) {
  const [next, setNext] = useState(status);
  const [note, setNote] = useState('');
  const [confirm, setConfirm] = useState(false);
  const operation = useOperation(() => { setConfirm(false); onSave(); });
  const save = () => operation.run(() => api.setCaseStatus(section, id, next, note.trim()));
  const options = section === 'appeals' ? ['OPEN', 'UNDER_REVIEW']
    : caseStatuses.filter(option => option !== 'ASSIGNED' || status === 'ASSIGNED');
  return <Card title="Review status"><form className="ta-stack" onSubmit={(event) => {
    event.preventDefault();
    if (next === 'RESOLVED' || next === 'DISMISSED') setConfirm(true);
    else if (next !== status) void save();
  }}>
    <label className="tp-field">Review status<select className="ui-input" value={next}
      onChange={event => setNext(event.target.value)}>
      {!options.includes(status) ? <option value={status}>{words(status)}</option> : null}
      {options.map(value => <option key={value} value={value}>{words(value)}</option>)}</select></label>
    {section !== 'appeals' ? <label className="tp-field">Status note (optional)<textarea className="ui-input" maxLength={4000}
      value={note} onChange={event => setNote(event.target.value)} /></label> : null}
    {operation.problem ? <Notice tone="bad">{operation.problem}</Notice> : null}
    <Button type="submit" disabled={operation.pending || next === status}>{operation.pending ? 'Saving…' : 'Save status'}</Button>
  </form>
    <Dialog open={confirm} onClose={() => { if (!operation.pending) setConfirm(false); }}
      title={next === 'DISMISSED' ? 'Dismiss this record?' : 'Resolve this record?'}
      description="The status and your note will be recorded in the audit log.">
      {operation.problem ? <Notice tone="bad">{operation.problem}</Notice> : null}
      <div className="ta-ops-actions">
        <Button type="button" tone="quiet" disabled={operation.pending} onClick={() => setConfirm(false)}>Cancel</Button>
        <Button type="button" disabled={operation.pending} onClick={() => void save()}>{operation.pending ? 'Saving…' : 'Confirm status'}</Button>
      </div>
    </Dialog>
  </Card>;
}

function NoteForm({ section, id, onSave }: { section: 'users' | 'reports' | 'cases' | 'appeals'; id: string; onSave: () => void }) {
  const [note, setNote] = useState('');
  const operation = useOperation(onSave);
  return <Card title="Staff note"><form className="ta-stack" onSubmit={(event) => {
    event.preventDefault(); if (note.trim()) void operation.run(async () => { await api.addNote(section, id, note.trim()); setNote(''); });
  }}>
    <label className="tp-field">Internal note<textarea className="ui-input" rows={3} maxLength={4000}
      value={note} onChange={event => setNote(event.target.value)} /></label>
    {operation.problem ? <Notice tone="bad">{operation.problem}</Notice> : null}
    <Button type="submit" disabled={operation.pending || !note.trim()}>{operation.pending ? 'Saving…' : 'Add staff note'}</Button>
  </form></Card>;
}

function AppealDecision({ id, onSave }: { id: string; onSave: () => void }) {
  const [decision, setDecision] = useState<'APPROVED' | 'DENIED' | null>(null);
  const [note, setNote] = useState('');
  const operation = useOperation(onSave);
  const explain = decision === 'APPROVED'
    ? 'Approving lifts the matching enforcement if it is still active.'
    : 'This records a final denial. Include the reason for the person who appealed.';
  return <Card title="Decide appeal">
    <div className="tp-actions">
      <Button tone="quiet" onClick={() => { setNote(''); setDecision('APPROVED'); }}>Review approval</Button>
      <Button tone="quiet" onClick={() => { setNote(''); setDecision('DENIED'); }}>Review denial</Button>
    </div>
    <Dialog open={decision !== null} title={decision === 'APPROVED' ? 'Confirm appeal approval' : 'Confirm appeal denial'}
      description={explain} onClose={() => { if (!operation.pending) setDecision(null); }}>
      <form className="ta-stack" onSubmit={(event) => {
        event.preventDefault();
        if (!decision || (decision === 'DENIED' && !note.trim())) return;
        void operation.run(async () => { await api.decideAppeal(id, decision, note.trim()); setDecision(null); });
      }}>
        <label className="tp-field">{decision === 'DENIED' ? 'Denial reason' : 'Decision note (optional)'}
          <textarea className="ui-input" value={note} maxLength={4000} rows={3}
            required={decision === 'DENIED'} onChange={event => setNote(event.target.value)} />
        </label>
        {operation.problem ? <Notice tone="bad">{operation.problem}</Notice> : null}
        <Button type="submit" disabled={operation.pending || (decision === 'DENIED' && !note.trim())}>
          {operation.pending ? 'Saving…' : decision === 'APPROVED' ? 'Approve appeal' : 'Deny appeal'}
        </Button>
      </form>
    </Dialog>
  </Card>;
}

function DatabaseView() {
  const runtime = useRead(api.database, []);
  const archives = useRead(api.backups, []);
  const [rotationOpen, setRotationOpen] = useState(false);
  const [replacement, setReplacement] = useState('');
  const [rotating, setRotating] = useState(false);
  const [rotationError, setRotationError] = useState('');
  const [rotationNotice, setRotationNotice] = useState('');
  const rotationBusy = useRef(false);
  const rotation = runtime.data?.credentialRotation;
  async function stagePassword() {
    if (!rotation?.allowed || !replacement || rotationBusy.current) return;
    rotationBusy.current = true;
    setRotating(true); setRotationError(''); setRotationNotice('');
    try {
      await api.stageDatabasePassword(replacement);
      setReplacement(''); setRotationOpen(false);
      setRotationNotice('Replacement saved for the next restart. The running database connection was not changed.');
      runtime.retry();
    } catch (error) {
      // Do not echo server or proxy errors alongside a submitted secret.
      void error;
      setReplacement('');
      setRotationError('Could not confirm the replacement was saved. Verify the password, then reload the saved status before retrying.');
    } finally { rotationBusy.current = false; setRotating(false); }
  }
  return <>
    <Card title="Database runtime">
      <LoadState waiting={runtime.waiting} error={runtime.error} retry={runtime.retry} />
      {runtime.data ? <Definition entries={[
        ['Engine', runtime.data.dialect], ['Source', runtime.data.source],
        ['Connected', runtime.data.runtime?.connected == null ? 'Not reported' : runtime.data.runtime.connected ? 'Yes' : 'No'],
        ['Failure count', runtime.data.runtime?.failures],
        ['Restart pending', runtime.data.pendingRestart ? 'Yes' : 'No'],
      ]} /> : null}
    </Card>
    <Card title="Database password">
      {rotationNotice ? <Notice tone="good">{rotationNotice}</Notice> : null}
      {rotation?.allowed ? <>
        <p className="ta-body-copy">Test and save a replacement for the current database connection without changing its server, database, or user.</p>
        <Button type="button" tone="quiet" onClick={() => { setReplacement(''); setRotationError(''); setRotationOpen(true); }}>Replace database password</Button>
      </> : <p className="ta-body-copy">{rotation?.reason || 'Password rotation is not available from this server.'}</p>}
      {rotationOpen ? <Dialog open title="Stage a replacement database password?"
        description="Trycord tests the new password on the existing database and, if accepted, saves it for the next restart. It does not restart this instance."
        onClose={() => { if (!rotationBusy.current) { setReplacement(''); setRotationOpen(false); } }}>
        <form className="ta-stack" onSubmit={(event) => { event.preventDefault(); void stagePassword(); }}>
          <label className="tp-field">Replacement password<input className="ui-input" type="password" autoComplete="new-password"
            value={replacement} maxLength={4096} required disabled={rotating} onChange={(event) => setReplacement(event.currentTarget.value)} /></label>
          {rotationError ? <Notice tone="bad">{rotationError}</Notice> : null}
          <div className="ta-ops-actions">
            <Button type="button" tone="quiet" disabled={rotating} onClick={() => { setReplacement(''); setRotationOpen(false); }}>Cancel</Button>
            <Button type="submit" disabled={!replacement || rotating}>{rotating ? 'Checking…' : 'Test and save replacement'}</Button>
          </div>
        </form>
      </Dialog> : null}
    </Card>
    <AdminDatabaseTools dialect={runtime.data?.dialect} onBackup={archives.retry} />
    <Card title="Backups on this host">
      <p className="ta-body-copy">Backups are listed here when the deployment makes them available. Restore commands stay on the host.</p>
      <LoadState waiting={archives.waiting} error={archives.error} retry={archives.retry}
        empty={archives.data?.backups.length === 0 ? 'No host backups recorded.' : undefined} />
      {archives.data?.backups.length ? <ul className="ta-history">{archives.data.backups.map((file, index) => <li key={file.name || index}>
        <strong>{file.name}</strong> <DateLabel value={file.writtenAt || file.createdAt || file.modifiedAt} />
        {file.bytes != null || file.size != null ? <p className="tp-meta">{file.bytes ?? file.size} bytes</p> : null}
      </li>)}</ul> : null}
    </Card>
  </>;
}
function Approvals() {
  const resource = useRead(api.approvals, []);
  const [selected, setSelected] = useState<AdminRecord | null>(null);
  const operation = useOperation(resource.retry);
  return <Card title="Pending registration">
    {resource.data?.connectionReview === 'invalid' ? <Notice tone="bad">
      The connection review ranges are invalid. They aren’t being applied.
    </Notice> : null}
    <LoadState waiting={resource.waiting} error={resource.error} retry={resource.retry} empty={resource.data
      ? !resource.data.enabled ? 'Manual registration approval is disabled on this instance.'
        : !resource.data.pending.length ? 'No registrations are waiting.' : undefined : undefined} />
    {resource.data?.enabled && resource.data.pending.length ? <ul className="ta-history">
      {resource.data.pending.map(row => <li className="ta-approval" key={row.id}><div>
        <Link className="tb-list-link" to={adminRoute('users', row.id)}>{itemTitle('users', row)}</Link>
        <p className="tp-meta"><DateLabel value={str(row, 'createdAt')} /></p>
        {row.reviewReason === 'Connection policy' ? <p className="ta-text">Held for review by the connection policy.</p> : null}
      </div><Button tone="quiet" onClick={() => setSelected(row)}>Review approval</Button></li>)}
    </ul> : null}
    <Dialog open={selected !== null} title="Approve registration" description={selected ? 'Allow ' + itemTitle('users', selected) + ' to sign in.' : undefined}
      onClose={() => { if (!operation.pending) setSelected(null); }}>
      {operation.problem ? <Notice tone="bad">{operation.problem}</Notice> : null}
      <Button disabled={operation.pending} onClick={() => {
        if (selected) void operation.run(async () => { await api.approveAccount(selected.id); setSelected(null); });
      }}>{operation.pending ? 'Approving…' : 'Approve account'}</Button>
    </Dialog>
  </Card>;
}
function PlatformRoles({ identity }: { identity: PlatformIdentity }) {
  const resource = useRead(api.roles, []);
  const [query, setQuery] = useState('');
  const [lookup, setLookup] = useState('');
  const [candidate, setCandidate] = useState<{ id: string; label: string; current?: string } | null>(null);
  const [role, setRole] = useState('');
  const [remove, setRemove] = useState<PlatformAssignment | null>(null);
  const [result, setResult] = useState('');
  const users = useRead(signal => lookup ? api.list('users', { q: lookup, limit: 10 }, signal) : Promise.resolve([]), [lookup]);
  const operation = useOperation(resource.retry);
  function choose(id: string, label: string, current?: string) {
    setCandidate({ id, label, current }); setRole(current || ''); setResult('');
  }
  const picked = resource.data?.roles.find(option => option.name === role);
  return <>
    <LoadState waiting={resource.waiting} error={resource.error} retry={resource.retry} />
    {resource.data ? <>
      <Card title="Assigned roles">
        {result ? <Notice tone="good">{result}</Notice> : null}
        <ul className="ta-history">{resource.data.admins.map(member => <li key={member.userId} className="ta-approval">
          <div><strong>{member.displayName || member.username || member.userId}</strong>
            <p className="tp-meta">{member.username ? '@' + member.username + ' · ' : ''}{member.roleLabel}</p></div>
          {member.userId !== identity.userId ? <div className="tp-actions">
            <Button tone="quiet" onClick={() => choose(member.userId, member.username || member.userId, member.role)}>Change role</Button>
            <Button tone="quiet" onClick={() => { setRemove(member); setResult(''); }}>Remove access</Button>
          </div> : <span className="tp-meta">Your account</span>}
        </li>)}</ul>
      </Card>
      <Card title="Assign a role"><form className="ta-filter-form" onSubmit={(event) => { event.preventDefault(); setLookup(query.trim()); }}>
          <label className="tp-field">Find an account to assign<input className="ui-input" type="search" value={query}
            onChange={event => setQuery(event.target.value)} required maxLength={100} /></label>
          <Button type="submit" disabled={!query.trim()}>Find account</Button>
        </form>
        {lookup ? <LoadState waiting={users.waiting} error={users.error} retry={users.retry}
          empty={users.data?.length === 0 ? 'No matching accounts.' : undefined} /> : null}
        {lookup && !!users.data?.length ? <ul className="ta-history">{users.data.map(person => {
          const member = resource.data?.admins.find(entry => entry.userId === person.id);
          const username = str(person, 'username');
          return <li className="ta-approval" key={person.id}><span>{username ? '@' + username : person.id}</span>
            {person.id !== identity.userId ? <Button tone="quiet" onClick={() => choose(person.id, username || person.id, member?.role)}>
              {member ? 'Change role' : 'Assign role'}</Button> : <span className="tp-meta">Your account</span>}
          </li>;
        })}</ul> : null}
      </Card>
      <Card title="Role catalogue"><ul className="ta-history">{resource.data.roles.map(option => <li key={option.name}>
        <strong>{option.label}</strong><p className="tp-description">{option.description}</p>
        <p className="tp-meta">{option.permissions.includes('*') ? 'All platform permissions' : option.permissions.length + ' platform permissions'}</p>
      </li>)}</ul></Card>
      {candidate ? <Dialog open title="Assign platform role" description={'Set instance-wide permissions for @' + candidate.label + '.'}
        onClose={() => { if (!operation.pending) setCandidate(null); }}>
        <form className="ta-stack" onSubmit={(event) => {
          event.preventDefault();
          if (!picked || role === candidate.current) return;
          void operation.run(async () => {
            await api.assignRole(candidate.id, role);
            setResult('Assigned ' + picked.label + ' to @' + candidate.label + '.');
            setCandidate(null);
          });
        }}>
          <label className="tp-field">Platform role<select className="ui-input" value={role} onChange={event => setRole(event.target.value)} required>
            <option value="">Choose a role</option>
            {resource.data.roles.map(option => <option key={option.name} value={option.name}>{option.label}</option>)}
          </select></label>
          {picked ? <p className="tp-meta">{picked.description}</p> : null}
          {operation.problem ? <Notice tone="bad">{operation.problem}</Notice> : null}
          <Button type="submit" disabled={operation.pending || !picked || role === candidate.current}>{operation.pending ? 'Saving…' : 'Confirm role'}</Button>
        </form>
      </Dialog> : null}
      {remove ? <Dialog open title="Remove platform access?" description={'This removes ' + remove.roleLabel + ' access for @' + (remove.username || remove.userId) + '.'}
        onClose={() => { if (!operation.pending) setRemove(null); }}>
        {operation.problem ? <Notice tone="bad">{operation.problem}</Notice> : null}
        <Button tone="danger" disabled={operation.pending} onClick={() => void operation.run(async () => {
          await api.removeRole(remove.userId);
          setResult('Removed platform access for @' + (remove.username || remove.userId) + '.');
          setRemove(null);
        })}>{operation.pending ? 'Removing…' : 'Confirm removal'}</Button>
      </Dialog> : null}
    </> : null}
  </>;
}
