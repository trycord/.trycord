import { useState, type FormEvent, type ReactNode } from 'react';
import { adminRoute, allowed, platformAdminApi as api, type AdminRecord, type AdminSection, type DetailSection,
  type ListSection, type PlatformIdentity, type Setting } from '../platform/platformAdminApi';
import { Link } from '../ui/Link';
import { Dialog } from '../ui/overlays';
import { Button, Card, Notice } from '../ui/primitives';
import { DateLabel, LoadState, Page, PageLink, readable, useRead } from './PageDirectory';
import { AdminPublicPages } from './AdminPublicPages';
import { IncidentConsole } from './IncidentConsole';
import './platform-admin.css';

const sections = [
  { id: 'overview', name: 'Instance overview', permission: 'platform.overview', group: 'Instance' },
  { id: 'settings', name: 'Configuration Centre', permission: 'platform.admin', group: 'Instance' },
  { id: 'incidents', name: 'Operational notices', permission: 'platform.admin', group: 'Instance' },
  { id: 'pages', name: 'Public pages', permission: 'platform.admin', group: 'Instance' },
  { id: 'database', name: 'Database', permission: 'platform.admin', group: 'Instance' },
  { id: 'mail', name: 'Mail', permission: 'platform.admin', group: 'Instance' },
  { id: 'voice', name: 'Voice infrastructure', permission: 'platform.admin', group: 'Instance' },
  { id: 'users', name: 'People', permission: 'platform.users.view', group: 'Trust & Safety' },
  { id: 'communities', name: 'Communities', permission: 'platform.communities.view', group: 'Trust & Safety' },
  { id: 'reports', name: 'Reports', permission: 'platform.reports.view', group: 'Trust & Safety' },
  { id: 'cases', name: 'Cases', permission: 'platform.cases.view', group: 'Trust & Safety' },
  { id: 'appeals', name: 'Appeals', permission: 'platform.appeals.view', group: 'Trust & Safety' },
  { id: 'audit', name: 'Audit log', permission: 'platform.audit.view', group: 'Trust & Safety' },
  { id: 'approvals', name: 'Approvals', permission: 'platform.approvals.manage', group: 'Administration' },
  { id: 'gdpr', name: 'Data requests', permission: 'platform.gdpr.manage', group: 'Administration' },
  { id: 'roles', name: 'Platform roles', permission: 'platform.admin', group: 'Administration' },
] as const;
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

function AdminNav({ identity, current }: { identity: PlatformIdentity; current: AdminSection }) {
  return <nav className="ta-nav" aria-label="Administration sections">
    {(['Instance', 'Trust & Safety', 'Administration'] as const).map(group => {
      const shown = sections.filter(entry => entry.group === group && allowed(identity, entry.permission));
      if (!shown.length) return null;
      return <div key={group} className="ta-nav-group"><span>{group}</span>
        {shown.map(entry => <Link key={entry.id} to={adminRoute(entry.id)}
          aria-current={entry.id === current ? 'page' : undefined}>{entry.name}</Link>)}
        {group === 'Instance' && allowed(identity, 'platform.admin') ? <Link to="/admin/announcements">Announcements</Link> : null}
      </div>;
    })}
  </nav>;
}

export function PlatformAdmin({ section, item }: { section?: string; item?: string }) {
  const access = useRead(api.identity, []);
  const selected = sections.find(entry => entry.id === (section || 'overview'));
  const permissionError = !access.waiting && !access.error && access.data && selected && !allowed(access.data, selected.permission);
  return <Page group="Administration" title={selected?.name || 'Administration'} summary={access.data?.roleLabel || 'Manage this Trycord instance.'}
    actions={<PageLink to="/status">Service status</PageLink>}>
    <LoadState waiting={access.waiting} error={access.error} retry={access.retry} />
    {access.data && selected ? <AdminNav identity={access.data} current={selected.id} /> : null}
    {permissionError ? <Notice tone="bad">Your platform role does not grant access to this section.</Notice> : null}
    {access.data && !selected ? <Notice tone="bad">This administration address does not exist in this client.</Notice> : null}
    {access.data && selected && allowed(access.data, selected.permission)
      ? <AdminBody key={selected.id + '/' + (item || '')} identity={access.data} section={selected.id} item={item} /> : null}
  </Page>;
}

function AdminBody({ identity, section, item }: { identity: PlatformIdentity; section: AdminSection; item?: string }) {
  if (section === 'pages') return <AdminPublicPages route={item} />;
  if (section === 'incidents') return <IncidentConsole item={item} />;
  if (item) {
    if (!detailSections.includes(section as DetailSection)) return <Notice tone="bad">This section does not have individual record pages.</Notice>;
    return <AdminDetail identity={identity} section={section as DetailSection} id={item} />;
  }
  if (listSections.includes(section as ListSection)) return <AdminList identity={identity} section={section as ListSection} />;
  if (section === 'overview') return <Overview />;
  if (section === 'settings') return <Configuration />;
  if (section === 'database') return <DatabaseView />;
  if (section === 'mail') return <MailView />;
  if (section === 'voice') return <VoiceView />;
  if (section === 'approvals') return <Approvals />;
  return <PlatformRoles />;
}

function Definition({ entries }: { entries: [string, ReactNode][] }) {
  return <dl className="ta-facts">{entries.map(([key, value]) => <div key={key}><dt>{key}</dt><dd>{value ?? '—'}</dd></div>)}</dl>;
}

function RecordList({ rows, section }: { rows: AdminRecord[]; section: ListSection }) {
  if (!rows.length) return null;
  const detail = detailSections.includes(section as DetailSection);
  return <ul className="tp-result-list">
    {rows.map(row => {
      const primary = itemTitle(section, row);
      const state = str(row, 'status', 'enforcement', 'enforcementState');
      const context = str(row, 'targetType', 'target_type', 'category', 'actorName', 'actor_name', 'requestType');
      const time = str(row, 'createdAt', 'created_at', 'requestedAt', 'updated_at');
      return <li key={row.id} className="tp-result"><div className="tp-result-body">
        <div className="tp-result-header">{detail ? <Link className="tb-list-link" to={adminRoute(section, row.id)}>{primary}</Link> : <strong>{primary}</strong>}
          <DateLabel value={time} /></div>
        {state || context ? <p className="tp-meta">{[context && words(context), state && words(state)].filter(Boolean).join(' · ')}</p> : null}
        {section === 'audit' && str(row, 'reason') ? <p className="tp-description ta-text">{str(row, 'reason')}</p> : null}
        {section === 'users' && str(row, 'username') && primary !== str(row, 'username') ? <p className="tp-meta">@{str(row, 'username')}</p> : null}
      </div></li>;
    })}
  </ul>;
}

const counters = [
  ['users', 'People'], ['servers', 'Communities'], ['enforcedUsers', 'Restricted accounts'],
  ['openReports', 'Open reports'], ['openCases', 'Open cases'], ['openAppeals', 'Open appeals'], ['activeRestrictions', 'Active restrictions'],
] as const;
function Overview() {
  const data = useRead(api.overview, []);
  return <>
    <LoadState waiting={data.waiting} error={data.error} retry={data.retry} />
    {data.data ? <><Card title="At a glance"><Definition entries={counters.map(([key, label]) => [label, data.data?.[key]])} /></Card>
      {data.data.recentAudit ? <Card title="Recent audit activity">
        <RecordList rows={data.data.recentAudit} section="audit" />
        {!data.data.recentAudit.length ? <LoadState empty="No audit activity yet." /> : null}
      </Card> : null}</> : null}
  </>;
}

function AdminList({ identity, section }: { identity: PlatformIdentity; section: ListSection }) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('');
  const [applied, setApplied] = useState({ query: '', filter: '', offset: 0 });
  const [showMore, setShowMore] = useState(false);
  const pagination = section === 'cases' || section === 'reports';
  const limit = showMore ? 100 : 25;
  const resource = useRead(signal => api.list(section, { limit,
    ...(applied.query ? { [section === 'audit' ? 'action' : 'q']: applied.query } : {}),
    ...(applied.filter ? { [section === 'users' || section === 'communities' ? 'state' : 'status']: applied.filter } : {}),
    ...(pagination ? { offset: applied.offset } : {}),
  }, signal), [section, limit, applied]);
  const filterOptions = statuses[section];
  return <>
    {searchable[section] || filterOptions ? <Card><form className="tp-form-row ta-form" onSubmit={(event) => {
      event.preventDefault(); setApplied({ query: query.trim(), filter, offset: 0 });
    }}>
      {searchable[section] ? <label className="tp-field">{searchable[section]}<input className="ui-input"
        value={query} maxLength={100} onChange={event => setQuery(event.target.value)} /></label> : null}
      {filterOptions ? <label className="tp-field">State<select className="ui-input" value={filter}
        onChange={event => setFilter(event.target.value)}><option value="">All states</option>
        {filterOptions.map(value => <option key={value} value={value}>{words(value)}</option>)}</select></label> : null}
      <Button type="submit">Apply filters</Button>
    </form></Card> : null}
    {section === 'audit' && allowed(identity, 'platform.audit.verify') ? <VerifyAudit /> : null}
    <Card title="Results">
      <LoadState waiting={resource.waiting} error={resource.error} retry={resource.retry}
        empty={resource.data?.length === 0 ? 'No matching records.' : undefined} />
      {resource.data ? <RecordList rows={resource.data} section={section} /> : null}
      {pagination && (applied.offset > 0 || (resource.data?.length ?? 0) >= limit) ? <nav className="tp-pager" aria-label="Results pages">
        <Button tone="quiet" disabled={applied.offset === 0 || resource.waiting}
          onClick={() => setApplied({ ...applied, offset: Math.max(0, applied.offset - limit) })}>Previous</Button>
        <span>Page {applied.offset / limit + 1}</span>
        <Button tone="quiet" disabled={(resource.data?.length ?? 0) < limit || resource.waiting}
          onClick={() => setApplied({ ...applied, offset: applied.offset + limit })}>Next</Button>
      </nav> : null}
      {!pagination && !showMore && (resource.data?.length ?? 0) >= limit ? <Button tone="quiet" onClick={() => setShowMore(true)}>Show up to 100</Button> : null}
      {!pagination && showMore && (resource.data?.length ?? 0) >= limit ? <p className="tp-meta">Showing the latest 100 matching records.</p> : null}
    </Card>
  </>;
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
  return <>
    <div><PageLink to={adminRoute(section)}>Back to results</PageLink></div>
    <LoadState waiting={result.waiting} error={result.error} retry={result.retry} />
    {response ? <>
      <Card title={label}>
        <Definition entries={[
          ['Record ID', id],
          ...([
            ['Username', str(row, 'username')], ['Owner', str(row, 'ownerDisplay', 'ownerName')],
            ['Members', str(row, 'memberCount')], ['Channels', str(row, 'channelCount')],
            ['Status', current && words(current)], ['Enforcement', words(str(detailEnforcement, 'state'))],
            ['Enforcement reason', str(detailEnforcement, 'reason')], ['Reporter', str(row, 'reporterDisplay', 'reporterName')],
            ['Assignee', str(row, 'assigneeDisplay', 'assigneeName') || str(field(row, 'assignee'), 'displayName', 'username')],
            ['Category', words(str(row, 'category'))], ['Severity', words(str(row, 'severity'))], ['Priority', words(str(row, 'priority'))],
            ['Reason', str(row, 'reason')], ['Decision note', str(row, 'decisionNote', 'resolutionNote')],
          ] as [string, string][]).filter(([, value]) => value),
        ]} />
        {content ? <p className="ta-text">{content}</p> : null}
        {ownedCase && allowed(identity, 'platform.cases.view') ? <PageLink to={adminRoute('cases', ownedCase)}>Open linked case</PageLink> : null}
      </Card>
      {manage && current && allowed(identity, manage) && (section === 'reports' || section === 'cases' ||
        (section === 'appeals' && ['OPEN', 'UNDER_REVIEW'].includes(current)))
        ? <ReviewForm key={current} section={section} id={id} status={current} onSave={result.retry} /> : null}
      {section === 'appeals' && ['OPEN', 'UNDER_REVIEW'].includes(current) && allowed(identity, 'platform.appeals.decide')
        ? <AppealDecision id={id} onSave={result.retry} /> : null}
      {section !== 'communities' && allowed(identity, notePermission) ? <NoteForm section={section} id={id} onSave={result.retry} /> : null}
      {(['actions', 'notes', 'events', 'audit'] as const).map(key => {
        const nestedCase = section === 'reports' && allowed(identity, 'platform.cases.view') ? field(response, 'case') : null;
        const entries = [...list(response, key), ...list(nestedCase, key)];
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
        const permission = sections.find(entry => entry.id === key)!.permission;
        return entries.length && allowed(identity, permission) ? <Card title={words(key)} key={key}><RecordList rows={entries} section={key} /></Card> : null;
      })}
    </> : null}
  </>;
}

function useOperation(onSave: () => void) {
  const [state, set] = useState<{ pending?: boolean; problem?: string }>({});
  return { ...state, run: async (operation: () => Promise<unknown>) => {
    if (state.pending) return;
    set({ pending: true });
    try { await operation(); set({}); onSave(); }
    catch (error) { set({ problem: readable(error) }); }
  } };
}

function ReviewForm({ section, id, status, onSave }: {
  section: 'reports' | 'cases' | 'appeals'; id: string; status: string; onSave: () => void;
}) {
  const [next, setNext] = useState(status);
  const [note, setNote] = useState('');
  const operation = useOperation(onSave);
  const options = section === 'appeals' ? ['OPEN', 'UNDER_REVIEW']
    : caseStatuses.filter(option => option !== 'ASSIGNED' || status === 'ASSIGNED');
  return <Card title="Review status"><form className="ta-stack" onSubmit={(event) => {
    event.preventDefault();
    if (next !== status) void operation.run(() => api.setCaseStatus(section, id, next, note.trim()));
  }}>
    <label className="tp-field">Review status<select className="ui-input" value={next}
      onChange={event => setNext(event.target.value)}>
      {!options.includes(status) ? <option value={status}>{words(status)}</option> : null}
      {options.map(value => <option key={value} value={value}>{words(value)}</option>)}</select></label>
    {section !== 'appeals' ? <label className="tp-field">Status note (optional)<textarea className="ui-input" maxLength={4000}
      value={note} onChange={event => setNote(event.target.value)} /></label> : null}
    {operation.problem ? <Notice tone="bad">{operation.problem}</Notice> : null}
    <Button type="submit" disabled={operation.pending || next === status}>{operation.pending ? 'Saving…' : 'Save status'}</Button>
  </form></Card>;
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

function Configuration() {
  const resource = useRead(api.settings, []);
  return <>
    <LoadState waiting={resource.waiting} error={resource.error} retry={resource.retry} />
    {resource.data ? <>
      {resource.data.status.pendingRestart?.length ? <Notice tone="info">Saved settings waiting for restart: {resource.data.status.pendingRestart.join(', ')}.</Notice> : null}
      {resource.data.envAuthority?.enabled ? <Notice tone="info">Deployment environment authority is enabled. Check where each change is written before saving.</Notice> : null}
      {resource.data.categories.map(category => <Card title={category.label} key={category.id}>
        <ul className="ta-settings">{category.settings.map(setting => <li key={setting.key}>
          {(setting.key === 'instance.name' || setting.key === 'instance.description') && !setting.locked && !setting.consequential && !setting.canonical && typeof setting.value === 'string'
            ? <IdentityField key={setting.value} setting={setting} keyName={setting.key} initial={setting.value} onSave={resource.retry} />
            : <SettingLine setting={setting} />}
        </li>)}</ul>
      </Card>)}
      {resource.data.deploymentOnly?.length ? <Card title="Managed by the deployment">
        <ul className="ta-history">{resource.data.deploymentOnly.map(item => <li key={item}><strong>{item}</strong></li>)}</ul></Card> : null}
    </> : null}
  </>;
}
function IdentityField({ setting, keyName, initial, onSave }: {
  setting: Setting; keyName: 'instance.name' | 'instance.description'; initial: string; onSave: () => void;
}) {
  const [value, setValue] = useState(initial);
  const operation = useOperation(onSave);
  function save(event: FormEvent) {
    event.preventDefault();
    if (value !== initial) void operation.run(() => api.saveIdentity(keyName, value.trim()));
  }
  return <form className="ta-stack" onSubmit={save}>
    <label className="tp-field">{setting.label}<input className="ui-input" value={value}
      required={keyName === 'instance.name'} maxLength={keyName === 'instance.name' ? 100 : 500}
      onChange={event => setValue(event.target.value)} /></label>
    {setting.description ? <p className="tp-meta">{setting.description}</p> : null}
    {setting.writesOnSave ? <p className="tp-meta">Writes to {setting.writesOnSave}.</p> : null}
    {operation.problem ? <Notice tone="bad">{operation.problem}</Notice> : null}
    <Button type="submit" disabled={operation.pending || value.trim() === initial || (keyName === 'instance.name' && !value.trim())}>
      {operation.pending ? 'Saving…' : 'Save ' + setting.label.toLowerCase()}
    </Button>
  </form>;
}
function SettingLine({ setting }: { setting: Setting }) {
  // Do not display arbitrary object values or echo anything resembling a secret.
  const value = setting.type === 'secret' ? (setting.set ? 'Configured (hidden)' : 'Not configured')
    : typeof setting.value === 'boolean' ? (setting.value ? 'Enabled' : 'Disabled')
    : typeof setting.value === 'number' ? String(setting.value)
    // Only selected non-sensitive text values are rendered, never headers, URLs, paths or arbitrary objects.
    : ['voice.provider', 'mail.mode', 'instance.backendRole', 'instance.name', 'instance.description'].includes(setting.key)
      && typeof setting.value === 'string' ? setting.value || 'Not set' : 'Value not shown';
  return <><strong>{setting.label}</strong><p className="tp-meta ta-text">{value}{setting.source ? ' · ' + words(setting.source) : ''}</p>
    {setting.description ? <p className="tp-description ta-text">{setting.description}</p> : null}
    {setting.pendingRestart ? <p className="tp-meta">Restart pending</p> : null}
    {setting.canonicalLabel ? <p className="tp-meta">Managed in {setting.canonicalLabel}.</p> : null}
  </>;
}

function DatabaseView() {
  const runtime = useRead(api.database, []);
  const archives = useRead(api.backups, []);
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
    <Card title="Existing backups">
      <LoadState waiting={archives.waiting} error={archives.error} retry={archives.retry}
        empty={archives.data?.backups.length === 0 ? 'No host backups recorded.' : undefined} />
      {archives.data?.backups.length ? <ul className="ta-history">{archives.data.backups.map((file, index) => <li key={file.name || index}>
        <strong>{file.name}</strong> <DateLabel value={file.writtenAt || file.createdAt || file.modifiedAt} />
        {file.bytes != null || file.size != null ? <p className="tp-meta">{file.bytes ?? file.size} bytes</p> : null}
      </li>)}</ul> : null}
    </Card>
  </>;
}
function MailView() {
  const resource = useRead(api.mail, []);
  return <Card title="Current mail configuration">
    <LoadState waiting={resource.waiting} error={resource.error} retry={resource.retry} />
    {resource.data ? <>
      <Definition entries={[
        ['Mode', words(resource.data.current)],
        ['Configuration', (resource.data.validation?.ok ?? resource.data.status.ready) ? 'Valid' : 'Needs attention'],
      ]} />
      {resource.data.validation?.problems?.length ? <ul className="ta-history">
        {resource.data.validation.problems.map(note => <li key={note} className="ta-text">{note}</li>)}</ul> : null}
      <p className="tp-meta">A valid configuration does not verify delivery. No test message is sent from this page.</p>
    </> : null}
  </Card>;
}
function VoiceView() {
  const resource = useRead(api.voice, []);
  return <Card title="Voice configuration">
    <LoadState waiting={resource.waiting} error={resource.error} retry={resource.retry}
      empty={resource.data?.settings.length === 0 ? 'No voice settings reported.' : undefined} />
    {resource.data?.settings.length ? <ul className="ta-settings">
      {resource.data.settings.map(setting => <li key={setting.key}><SettingLine setting={setting} /></li>)}
    </ul> : null}
    <p className="tp-meta">Shows what the instance has configured, not a live media test.</p>
  </Card>;
}
function Approvals() {
  const resource = useRead(api.approvals, []);
  const [selected, setSelected] = useState<AdminRecord | null>(null);
  const operation = useOperation(resource.retry);
  return <Card title="Pending registration">
    <LoadState waiting={resource.waiting} error={resource.error} retry={resource.retry} empty={resource.data
      ? !resource.data.enabled ? 'Manual registration approval is disabled on this instance.'
        : !resource.data.pending.length ? 'No registrations are waiting.' : undefined : undefined} />
    {resource.data?.enabled && resource.data.pending.length ? <ul className="ta-history">
      {resource.data.pending.map(row => <li className="ta-approval" key={row.id}><div>
        <Link className="tb-list-link" to={adminRoute('users', row.id)}>{itemTitle('users', row)}</Link>
        <p className="tp-meta"><DateLabel value={str(row, 'createdAt')} /></p>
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
function PlatformRoles() {
  const resource = useRead(api.roles, []);
  return <>
    <LoadState waiting={resource.waiting} error={resource.error} retry={resource.retry} />
    {resource.data ? <>
      <Card title="Role catalogue"><ul className="ta-history">{resource.data.roles.map(role => <li key={role.name}>
        <strong>{role.label}</strong><p className="tp-description">{role.description}</p>
        <p className="tp-meta">{role.permissions.includes('*') ? 'All platform permissions' : role.permissions.length + ' platform permissions'}</p>
      </li>)}</ul></Card>
      <Card title="Assigned roles"><ul className="ta-history">{resource.data.admins.map(member => <li key={member.userId}>
        <strong>{member.displayName || member.username || member.userId}</strong><p className="tp-meta">{member.roleLabel}</p>
      </li>)}</ul></Card>
    </> : null}
  </>;
}
