import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link } from '../ui/Link';
import { Dialog } from '../ui/overlays';
import { Button, Notice } from '../ui/primitives';
import { LoadState, readable, useRead } from './PageDirectory';
import { platformAdminApi as api, type AdminSettings, type Setting, type SettingValue } from '../platform/platformAdminApi';
import { RuntimeMetricsPanel } from './RuntimeMetricsPanel';
import { AdminStressTest } from './AdminStressTest';
import { AdminBackendRestart } from './AdminBackendRestart';
import './admin-operations.css';
import './admin-configuration.css';

// Generic catalogue metadata does not make an arbitrary value safe to display.
// New keys intentionally stay read-only and unrendered until reviewed.
const activityAvailabilityKeys = new Set([
  'activities.enabled', 'activities.soloEnabled', 'activities.multiplayerEnabled',
  'activities.relayEnabled', 'activities.bridgeEnabled', 'activities.andromedaEnabled',
  'activities.containmentEnabled', 'activities.velocityEnabled', 'activities.sovereignEnabled',
  'activities.blackoutEnabled', 'activities.sketch',
]);
const communityFeatureKeys = new Set([
  'messaging.mentionEveryone', 'features.personalSpaces', 'voice.dmVideo',
]);
const safeKeys = new Set([
  ...activityAvailabilityKeys,
  ...communityFeatureKeys,
  'activities.blackoutSolo', 'activities.sovereignSolo', 'activities.velocitySolo', 'activities.containmentSolo', 'activities.andromedaSolo', 'activities.bridgeSolo', 'activities.bridgeMultiplayer', 'activities.sketch', 'activities.relayPractice', 'activities.relayVersus', 'activities.relayMaxTeamSize', 'activities.relayPhysics', 'activities.relayQuickPlay', 'activities.relayElevatedArenas', 'activities.relayLoadoutStats', 'activities.relayBotFallback', 'activities.relayLobbyBots', 'activities.relayRounds',
  'instance.name', 'instance.description', 'instance.publicUrl', 'instance.supportUrl',
  'instance.backendRole', 'instance.discoverable', 'instance.quickSetup',
  'registration.enabled', 'registration.approval', 'registration.emailVerification',
  'security.sessionTtlDays', 'security.loginRateLimit', 'security.require2fa',
  'content.allowedUploadTypes', 'content.maxUploadBytes', 'content.discovery',
  'messaging.maxPayload', 'messaging.heartbeatMs', 'notifications.provider',
  'search.provider', 'search.historyLimit', 'localisation.defaultLocale', 'localisation.allowedLocales',
  'localisation.allowCommunityPacks', 'themes.allowCommunityThemes', 'incidents.statusPageEnabled',
  'features.uploads', 'features.bots', 'features.webhooks', 'features.push', 'continuum.enabled',
  'storage.provider', 'storage.quotaMb', 'storage.s3Bucket', 'storage.s3AccessKeyId',
  'storage.s3Region', 'storage.s3Endpoint', 'storage.s3ForcePathStyle',
  'limits.rateMax', 'cpu.worker_count', 'cpu.concurrent_jobs',
  'cpu.runtime_profile', 'cpu.optional_backfills', 'cpu.claim_rate',
  'cpu.idle_poll_min_ms', 'cpu.idle_poll_max_ms', 'cpu.search_backfill_batch',
  'cpu.search_backfill_delay_ms', 'cpu.embed_backfill_batch', 'cpu.embed_backfill_interval_ms',
  'cpu.federation_delivery_concurrency', 'cpu.federation_inbound_concurrency',
  'cpu.embed_backfill_concurrency', 'cpu.multithreading', 'cpu.thread_count',
  'cpu.thread_heap_mb', 'cpu.thread_queue_max', 'cpu.thread_idle_ms',
  'cpu.metrics_enabled', 'cpu.metrics_interval_ms', 'cpu.metrics_history_samples',
  'retention.notificationsDays',
  'retention.jobHistoryDays', 'retention.auditDays', 'retention.continuumDays',
  'server.port', 'server.hostType', 'dashboard.mode',
]);
const basicKeys = new Set([
  ...activityAvailabilityKeys,
  'instance.name', 'instance.description', 'instance.publicUrl', 'instance.supportUrl', 'instance.discoverable',
  'registration.enabled', 'registration.approval', 'registration.emailVerification',
  'security.require2fa', 'content.discovery', 'features.uploads', 'features.bots',
  'storage.provider', 'activities.blackoutSolo', 'activities.sovereignSolo', 'activities.velocitySolo', 'activities.containmentSolo', 'activities.andromedaSolo', 'activities.bridgeSolo', 'activities.bridgeMultiplayer', 'activities.sketch', 'activities.relayPractice', 'activities.relayVersus', 'activities.relayMaxTeamSize', 'activities.relayPhysics', 'activities.relayQuickPlay', 'activities.relayElevatedArenas', 'activities.relayLoadoutStats', 'activities.relayBotFallback', 'activities.relayLobbyBots', 'activities.relayRounds',
]);
const configurationGroups = [
  { label: 'Instance', ids: ['general', 'features', 'registration', 'security'] },
  { label: 'Communication', ids: ['messaging', 'notifications', 'voice', 'mail', 'content'] },
  { label: 'Appearance and language', ids: ['themes', 'localisation'] },
  { label: 'Infrastructure', ids: ['deployment', 'limits', 'storage', 'search', 'retention', 'continuum', 'incidents'] },
] as const;
const groupedAreas = new Set<string>(configurationGroups.flatMap(group => [...group.ids]));

const sensitiveAction = new Set([
  'activities.enabled', 'activities.multiplayerEnabled', 'activities.relayEnabled', 'activities.sketch',
  'content.discovery', 'instance.discoverable', 'instance.backendRole', 'instance.publicUrl',
  'server.port', 'server.hostType', 'continuum.enabled', 'limits.rateMax',
  'storage.provider', 'storage.s3Endpoint', 'storage.s3Bucket', 'storage.s3AccessKeyId',
]);
const sources: Record<string, string> = { default: 'Default', environment: 'Deployment environment' };
type FinalConfig = Pick<AdminSettings, 'categories' | 'status'>;
type Action = { setting: Setting; kind: 'save'; value: SettingValue } | { setting: Setting; kind: 'reset' };
type Submit = (action: Action) => void;
type Draft = string | boolean;
type SaveAction = Extract<Action, { kind: 'save' }>;

function choices(setting: Setting) {
  return setting.allowed || null;
}

function safeUrl(text: string) {
  if (!text) return true;
  try {
    const url = new URL(text);
    return /^(https?:)$/.test(url.protocol) && !url.username && !url.password && !url.search && !url.hash;
  } catch { return false; }
}

function dashboardActivitySwitch(setting: Setting) {
  return ['global','activity','mode'].includes(setting.activitySwitch ?? '')
    && /^activities\.[A-Za-z][A-Za-z0-9]*$/.test(setting.key)
    && setting.type === 'boolean' && typeof setting.value === 'boolean';
}
const legacyGameNames = {
  relay: 'Relay', bridge: 'Bridge', blackout: 'Blackout', containment: 'Containment',
  sovereign: 'Sovereign', velocity: 'Velocity', andromeda: 'Andromeda', sketch: 'Sketch Together',
} as const;

function activityGroup(setting: Setting) {
  if (setting.type === 'secret' || !/^activities\.[A-Za-z][A-Za-z0-9]*$/.test(setting.key)
    || (!safeKeys.has(setting.key) && !dashboardActivitySwitch(setting))) return undefined;
  const group = setting.activityGroup;
  if (group && /^[a-z][a-z0-9-]*$/.test(group.id) && typeof group.name === 'string' && group.name.trim()) return group;
  if (!safeKeys.has(setting.key)) return undefined;
  for (const [id, name] of Object.entries(legacyGameNames)) {
    const suffix = setting.key.slice(('activities.' + id).length);
    if (setting.key.startsWith('activities.' + id) && (!suffix || /^[A-Z]/.test(suffix))) return { id, name };
  }
  return undefined;
}

function isGameSwitch(setting: Setting) {
  return setting.activitySwitch === 'activity' || activityAvailabilityKeys.has(setting.key);
}

function showValue(setting: Setting): SettingValue | undefined {
  if ((!safeKeys.has(setting.key) && !dashboardActivitySwitch(setting)) || setting.type === 'secret') return undefined;
  const { type, value } = setting;
  if (communityFeatureKeys.has(setting.key) && type !== 'boolean') return undefined;
  if (type === 'boolean' && typeof value === 'boolean') return value;
  if (type === 'integer' && typeof value === 'number' && Number.isSafeInteger(value)) return value;
  if (type === 'list' && Array.isArray(value) && value.every(item => typeof item === 'string')) return value;
  if (type === 'string' && typeof value === 'string') return value;
  if (type === 'url' && typeof value === 'string' && safeUrl(value)) return value;
  return undefined;
}

function controlDraft(value: SettingValue): string | boolean {
  return typeof value === 'boolean' ? value : Array.isArray(value) ? value.join(', ') : String(value);
}

function parse(setting: Setting, draft: string | boolean): { value: SettingValue } | { error: string } {
  if (typeof draft === 'boolean') return { value: draft };
  const clean = draft.trim();
  if (setting.type === 'integer') {
    if (!/^-?\d+$/.test(clean) || !Number.isSafeInteger(Number(clean))) return { error: 'Enter a whole number.' };
    const number = Number(clean);
    if (setting.min != null && number < setting.min) return { error: 'Must be at least ' + setting.min + '.' };
    if (setting.max != null && number > setting.max) return { error: 'Must be at most ' + setting.max + '.' };
    return { value: number };
  }
  if (setting.type === 'list') return { value: clean.split(/[,\n]+/).map(piece => piece.trim()).filter(Boolean) };
  const allowed = choices(setting);
  if (allowed?.length && !allowed.includes(clean)) return { error: 'Choose a supported value.' };
  if (setting.type === 'url') {
    if (!safeUrl(clean)) return { error: 'Use an HTTP(S) URL without credentials, query strings, or fragments.' };
    if (clean) {
      const url = new URL(clean);
      return { value: url.origin + (url.pathname === '/' ? '' : url.pathname.replace(/\/+$/, '')) };
    }
  }
  if (setting.key === 'instance.name' && !clean) return { error: 'Enter an instance name.' };
  return { value: clean };
}

// Old bookmarked area filters are navigation aliases, not separate editors.
export function configurationAreaDestination(area: string | null) {
  return area === 'voice' ? '/admin/voice' : area === 'mail' ? '/admin/mail' : null;
}

// These are the keys the current dedicated editors actually cover. A
// future or custom backend's unrecognised key keeps its read-only view.
const voiceEditorKeys = new Set(['voice.enabled', 'voice.provider', 'voice.screenSharing', 'voice.camera', 'voice.stageChannels']);
const mailEditorKeys = new Set([
  'mail.mode', 'mail.from', 'mail.moderationNotices',
  'mail.smtpHost', 'mail.smtpPort', 'mail.smtpUser', 'mail.smtpSecure', 'mail.smtpRejectUnauthorized', 'mail.smtpPassword',
  'mail.apiEndpoint', 'mail.apiAuthHeader', 'mail.apiAuthPrefix', 'mail.apiFromField', 'mail.apiToField',
  'mail.apiSubjectField', 'mail.apiTextField', 'mail.apiHtmlField', 'mail.apiKey',
  'mail.deomailApiKey', 'mail.resendApiKey',
]);

function canonicalOwner(setting: Setting) {
  if (setting.canonical) return setting.canonical;
  // DM video is an instance feature; only the transport belongs in Voice.
  if (setting.key === 'voice.dmVideo') return null;
  return setting.key.startsWith('voice.') ? 'admin.voice'
    : setting.key.startsWith('mail.') ? 'admin.mail' : null;
}

function SettingMetadata({ setting, deploymentOnly }: { setting: Setting; deploymentOnly: boolean }) {
  return <div className="ta-config-meta">
    {setting.source && sources[setting.source] ? <span>{sources[setting.source]}</span> : null}
    {setting.pendingRestart ? <span className="ta-config-warn">Restart pending</span>
      : setting.restartRequired ? <span>Requires restart</span> : null}
    {deploymentOnly || setting.locked ? <span>Locked</span> : null}
    {setting.seededFrom && !setting.locked ? <span>Initially set by deployment</span> : null}
  </div>;
}

function ReadOnlySetting({ setting, deploymentOnly }: { setting: Setting; deploymentOnly: boolean }) {
  const value = showValue(setting);
  const state = setting.type === 'secret' ? (setting.set ? 'Configured (hidden)' : 'Not configured')
    : typeof value === 'boolean' ? (value ? 'On' : 'Off')
    : Array.isArray(value) ? value.join(', ') || 'No entries'
    : value === undefined ? 'Read only' : String(value) || 'Not set';
  const owner = canonicalOwner(setting);
  return <>
    <div className="ta-config-row-head"><strong>{setting.label}</strong><span className="ta-config-value">{state}</span></div>
    {setting.description ? <p className="ta-config-copy">{setting.description}</p> : null}
    <SettingMetadata setting={setting} deploymentOnly={deploymentOnly} />
    {owner ? <p className="ta-config-copy">
      {owner === 'admin.voice' ? <Link to="/admin/voice">Manage in Voice and video</Link>
        : owner === 'admin.mail' ? <Link to="/admin/mail">Manage in Email</Link>
        : 'Managed in another administration screen.'}
    </p> : null}
    {deploymentOnly || setting.locked ? <p className="ta-config-copy">
      {setting.lockedReason || 'Change this setting in your deployment configuration.'}
    </p> : !owner && value === undefined && setting.type !== 'secret'
      ? <p className="ta-config-copy">No dashboard control is available for this setting.</p> : null}
  </>;
}

function SettingEditor({ setting, value, draft, setDraft, submit, busy, compact = false }: {
  setting: Setting; value: SettingValue; draft: Draft; setDraft: (draft: Draft) => void;
  submit: Submit; busy: boolean; compact?: boolean;
}) {
  const id = useId();
  const initialDraft = controlDraft(value);
  const [attempted, setAttempted] = useState(false);
  const result = parse(setting, draft);
  const change = 'value' in result && JSON.stringify(result.value) !== JSON.stringify(value);
  const invalid = 'error' in result ? result.error : '';
  const env = setting.writesOnSave === 'deployment environment';
  const options = choices(setting);
  function send(event: FormEvent) {
    event.preventDefault();
    setAttempted(true);
    if (busy || !change || !('value' in result)) return;
    submit({ kind: 'save', setting, value: result.value });
  }
  const inputOptions = { id, disabled: busy, 'aria-describedby': setting.description ? id + '-desc' : undefined,
    'aria-invalid': (attempted || draft !== initialDraft) && !!invalid };
  const boolean = typeof draft === 'boolean';
  return <form className={'ta-config-editor' + (compact ? ' ta-config-editor-compact'
    : boolean ? ' ta-config-editor-toggle' : '')} onSubmit={send} noValidate>
    <div className="ta-config-row-head">
      {!compact ? <label htmlFor={id}>{setting.label}</label> : null}
      {typeof draft === 'boolean' ? <label className="ta-config-switch">
        <input {...inputOptions} type="checkbox" role="switch" className="ui-switch-input" checked={draft}
          aria-label={setting.label} onChange={(event) => setDraft(event.currentTarget.checked)} />
        <span className="ta-config-switch-state" aria-hidden="true">{draft ? 'On' : 'Off'}</span>
      </label> : null}
    </div>
    {setting.description ? <p id={id + '-desc'} className={compact ? 'ta-config-switch-description' : 'ta-config-copy'}>{setting.description}</p> : null}
    {typeof draft === 'string' ? options?.length
      ? <select {...inputOptions} className="ui-input" value={draft} onChange={event => setDraft(event.currentTarget.value)}>
        {!options.includes(draft) ? <option value={draft} disabled>Unsupported value</option> : null}
        {options.map(option => <option key={option} value={option}>{option || 'Not set'}</option>)}
      </select>
      : setting.type === 'list' || setting.key === 'instance.description'
        ? <textarea {...inputOptions} className="ui-input ta-config-textarea" rows={2} maxLength={setting.type === 'list' ? 2048 : 500}
          value={draft} onChange={event => setDraft(event.currentTarget.value)} />
        : <input {...inputOptions} className="ui-input" type={setting.type === 'url' ? 'url' : setting.type === 'integer' ? 'number' : 'text'}
          min={setting.min ?? undefined} max={setting.max ?? undefined} step={setting.type === 'integer' ? 1 : undefined}
          maxLength={setting.key === 'instance.name' ? 100 : 512} value={draft} onChange={event => setDraft(event.currentTarget.value)} />
      : null}
    {setting.type === 'list' ? <p className="ta-config-copy">Separate items with commas or new lines.</p> : null}
    {!compact || setting.pendingRestart || setting.restartRequired ? <SettingMetadata setting={setting} deploymentOnly={false} /> : null}
    {env ? <p className="ta-config-copy">Saving writes to the deployment environment.</p> : null}
    {invalid && (attempted || draft !== initialDraft) ? <p className="ta-config-error" role="status">{invalid}</p> : null}
    <div className="ta-config-actions">
      {(!compact && !boolean) || change ? <Button type="submit" aria-label={'Save ' + setting.label.toLowerCase()}
        disabled={busy || !change}>{compact || boolean ? 'Save' : 'Save ' + setting.label.toLowerCase()}</Button> : null}
      {draft !== initialDraft ? <Button tone="quiet" disabled={busy} onClick={() => { setDraft(initialDraft); setAttempted(false); }}>Discard edit</Button> : null}
      {(setting.source === 'instance' || (env && setting.source === 'environment')) ? <Button tone="quiet"
        aria-label={'Reset ' + setting.label.toLowerCase()} disabled={busy}
        onClick={() => submit({ kind: 'reset', setting })}>Reset</Button> : null}
    </div>
  </form>;
}

const activityOffReasons: Record<string, string> = {
  'activities-off': 'Activities are off instance-wide',
  'game-off': 'Game is off',
  'mode-off': 'Mode is off',
  'solo-off': 'Solo modes are off instance-wide',
  'multiplayer-off': 'Multiplayer is off instance-wide',
  'voice-off': 'Voice is off on this instance',
};

function availabilityLabel(setting?: Setting, summary = false) {
  const availability = setting?.activityAvailability;
  if (!availability || !Number.isSafeInteger(availability.active)
    || !Number.isSafeInteger(availability.total) || !Array.isArray(availability.reasons)
    || availability.total < 1 || availability.active < 0 || availability.active > availability.total) return '';
  const { active, total, reasons } = availability;
  if (active) return summary ? (active === total ? 'Available' : active + ' of ' + total + ' modes available') : 'Available';
  const labels = reasons.filter(reason => reason !== 'mode-off').map(reason => activityOffReasons[reason]).filter(Boolean);
  return labels.length ? labels.join(' · ') : summary && total > 1 ? 'No modes enabled' : 'Off';
}

function GameSettings({ name, search, status, controls, children }: {
  name: string; search: string; status: string; controls: ReactNode; children?: ReactNode;
}) {
  const panel = useId();
  const [toggle, setToggle] = useState<{ search: string; open: boolean } | null>(null);
  const expanded = toggle?.search === search ? toggle.open : !!search;
  const statusId = panel + '-status';
  return <div className="ta-config-game-row">
    <div className="ta-config-game-title">
      {children ? <button type="button" className="ta-config-game-label ta-config-game-trigger"
      aria-expanded={expanded} aria-controls={panel} aria-describedby={status ? statusId : undefined} onClick={() => setToggle({ search, open: !expanded })}>
      <span className="ta-config-game-chevron" aria-hidden="true">›</span>{name}
      </button> : <strong className="ta-config-game-label">{name}</strong>}
      {status ? <span id={statusId} className="ta-config-game-status">{status}</span> : null}
    </div>
    {controls}
    {children ? <div id={panel} className="ta-config-game-panel" hidden={!expanded}>{children}</div> : null}
  </div>;
}

const performanceGroups = [
  { title: 'Runtime & worker budgets', description: 'Choose a hardware profile and control background processing pressure.', keys: ['cpu.runtime_profile','cpu.worker_count','cpu.concurrent_jobs','cpu.claim_rate','cpu.idle_poll_min_ms','cpu.idle_poll_max_ms'] },
  { title: 'CPU execution', description: 'Control single-thread or bounded multithread operation.', keys: ['cpu.multithreading','cpu.thread_count','cpu.thread_heap_mb','cpu.thread_queue_max','cpu.thread_idle_ms'] },
  { title: 'Background maintenance', description: 'Schedule search and preview backfills without starving conversations.', keys: ['cpu.optional_backfills','cpu.search_backfill_batch','cpu.search_backfill_delay_ms','cpu.embed_backfill_batch','cpu.embed_backfill_interval_ms','cpu.embed_backfill_concurrency'] },
  { title: 'Federation workload', description: 'Bound delivery and inbound processing independently.', keys: ['cpu.federation_delivery_concurrency','cpu.federation_inbound_concurrency'] },
  { title: 'Monitoring & request limits', description: 'Tune resource sampling and instance-wide request handling.', keys: ['cpu.metrics_enabled','cpu.metrics_interval_ms','cpu.metrics_history_samples','limits.rateMax'] },
] as const;
const performanceKeys = new Set<string>(performanceGroups.flatMap(group => [...group.keys]));
type ObservatoryView = 'overview' | 'configuration' | 'stress' | 'maintenance';

export function AdminConfiguration({ basic = false, credentialsAvailable = false, routeArea, observatory = false }: {
  basic?: boolean; credentialsAvailable?: boolean; routeArea?: string; observatory?: boolean;
} = {}) {
  const resource = useRead(api.settings, []);
  const [updated, setUpdated] = useState<FinalConfig | null>(null);
  const [selected, setSelected] = useState(() => {
    const area = routeArea ?? new URLSearchParams(globalThis.location?.search || '').get('area');
    return area === 'activities' ? 'features' : area || '';
  });
  const [query, setQuery] = useState('');
  const [observatoryView, setObservatoryView] = useState<ObservatoryView>('overview');
  useEffect(() => {
    if (routeArea === undefined) return;
    setSelected(routeArea === 'activities' ? 'features' : routeArea);
    setQuery('');
  }, [routeArea]);
  const [pending, setPending] = useState<Action | null>(null);
  const [pendingBatch, setPendingBatch] = useState<SaveAction[] | null>(null);
  const [drafts, setDrafts] = useState<Map<string, Draft>>(() => new Map());
  const [batchFeedback, setBatchFeedback] = useState<{ ok: boolean; message: string } | null>(null);
  const [working, setWorking] = useState(false);
  const busyRef = useRef(false);
  const [feedback, setFeedback] = useState<{ key: string; ok: boolean; message: string } | null>(null);
  const data = resource.data;
  const current = updated || data;
  const sourceCategories = current?.categories || [];
  const activityChoices = sourceCategories.find(category => category.id === 'activities')?.settings ?? [];
  const featureChoices = sourceCategories.find(category => category.id === 'features');
  const flagChoices = new Map((featureChoices?.settings ?? []).map(setting => [setting.key, setting]));
  for (const setting of activityChoices) if (!flagChoices.has(setting.key)) flagChoices.set(setting.key, setting);
  const featureCategory = { id: 'features', label: 'Features and availability', settings: [...flagChoices.values()] };
  const displayCategories = sourceCategories
    .filter(category => category.id !== 'activities')
    .map(category => category.id === 'features' ? featureCategory : category);
  if (!featureChoices && activityChoices.length) displayCategories.push(featureCategory);
  const categories = displayCategories.map(category => ({
    ...category,
    settings: category.settings.filter(setting => {
      if (voiceEditorKeys.has(setting.key) || mailEditorKeys.has(setting.key)) return false;
      if (credentialsAvailable && setting.key === 'storage.s3SecretKey') return false;
      return true;
    }),
  })).filter(category => category.settings.length && (!observatory || category.id === 'limits'));
  const needle = query.trim().toLocaleLowerCase();
  const explicitlySelected = categories.some(category => category.id === selected) ? selected : '';
  const defaultArea = categories.find(category => category.id === 'general')?.id || categories[0]?.id || '';
  const visibleArea = observatory ? 'limits' : needle || selected === '__all' ? '' : explicitlySelected || defaultArea;
  const values = new Map(sourceCategories.flatMap(category => category.settings.map(setting => [setting.key, setting.value] as const)));
  const visible = categories.filter(category => !visibleArea || category.id === visibleArea).map(category => ({
    ...category,
    settings: category.settings.filter(setting => (!basic || needle || explicitlySelected || selected==='__all' || category.id === 'features' || basicKeys.has(setting.key))
      && (!setting.showIf || values.get(setting.showIf.key) === setting.showIf.value)
      && (!needle || [setting.key, setting.label, setting.description, category.label, activityGroup(setting)?.name]
        .some(value => value?.toLocaleLowerCase().includes(needle)))),
  })).filter(category => category.settings.length);

  const settingsByKey = new Map(categories.flatMap(category =>
    category.settings.map(setting => [setting.key, setting] as const)));
  const editableHere = (setting: Setting) => !(setting.key === 'dashboard.mode' || data?.deploymentOnly?.includes(setting.key))
    && !setting.locked && !canonicalOwner(setting) && showValue(setting) !== undefined;
  const changes: SaveAction[] = [];
  const invalidDrafts: string[] = [];
  for (const [key, draft] of drafts) {
    const setting = settingsByKey.get(key);
    if (!setting || !editableHere(setting) || (setting.showIf && values.get(setting.showIf.key) !== setting.showIf.value)) {
      invalidDrafts.push(setting?.label ?? key);
      continue;
    }
    const result = parse(setting, draft);
    if ('error' in result) invalidDrafts.push(setting.label);
    else if (JSON.stringify(result.value) !== JSON.stringify(showValue(setting))) {
      changes.push({ kind: 'save', setting, value: result.value });
    }
  }

  function clearDrafts(keys: string[]) {
    setDrafts(previous => {
      const remaining = new Map(previous);
      for (const key of keys) remaining.delete(key);
      return remaining;
    });
  }

  function editorDraft(setting: Setting, value: SettingValue) {
    const initial = controlDraft(value);
    return {
      draft: drafts.get(setting.key) ?? initial,
      setDraft: (draft: Draft) => {
        setBatchFeedback(null);
        setDrafts(previous => {
          const next = new Map(previous);
          if (draft === initial) next.delete(setting.key);
          else next.set(setting.key, draft);
          return next;
        });
      },
    };
  }

  async function applyBatch(batch: SaveAction[]) {
    if (busyRef.current || !batch.length) return;
    busyRef.current = true;
    setWorking(true); setBatchFeedback(null); setFeedback(null); setPendingBatch(null);
    const entries = Object.fromEntries(batch.map(({ setting, value }) => [setting.key, value]));
    try {
      const answer = await api.saveSettings(entries, true);
      setUpdated(answer);
      clearDrafts(Object.keys(entries));
      const count = answer.changed?.length ?? batch.length;
      const restart = answer.status.pendingRestart?.some(key => Object.hasOwn(entries, key));
      setBatchFeedback({ ok: true, message: count === 0 ? 'No settings needed saving.'
        : count + (count === 1 ? ' setting saved.' : ' settings saved.')
          + (restart ? ' Restart required for some changes to take effect.' : '') });
    } catch (failure) {
      setBatchFeedback({ ok: false, message: readable(failure) + ' Your drafts are still here.' });
    } finally { busyRef.current = false; setWorking(false); }
  }

  async function apply(action: Action) {
    if (busyRef.current) return;
    busyRef.current = true;
    setWorking(true); setFeedback(null); setBatchFeedback(null); setPending(null);
    const { setting } = action;
    try {
      const answer = action.kind === 'reset' ? await api.resetSetting(setting.key)
        : await api.saveSetting(setting.key, action.value, !!setting.consequential);
      setUpdated(answer);
      clearDrafts([setting.key]);
      const active = answer.categories.flatMap(category => category.settings).find(entry => entry.key === setting.key);
      setFeedback({ key: setting.key, ok: true, message: setting.label + (action.kind === 'reset' ? ' reset.' : ' saved.')
        + (active?.pendingRestart ? ' Restart required for this change to take effect.' : '') });
    } catch (failure) { setFeedback({ key: setting.key, ok: false, message: readable(failure) }); }
    finally { busyRef.current = false; setWorking(false); }
  }

  function submit(action: Action) {
    if (busyRef.current) return;
    const { setting } = action;
    if (action.kind === 'reset' || setting.consequential || setting.key.startsWith('retention.') || sensitiveAction.has(setting.key)
      || setting.writesOnSave === 'deployment environment') {
      setPending(action);
    } else { void apply(action); }
  }

  const shownCount = visible.reduce((count, category) => count + category.settings.length, 0);
  const areaName = categories.find(category => category.id === visibleArea)?.label || 'All areas';

  return <div className={'ta-config ops-workspace' + (observatory ? ' ta-observatory-workspace' : '')}>
    <LoadState waiting={resource.waiting} error={resource.error} retry={resource.retry} />
    {current ? <>
      {observatory ? <>
        <nav className="ta-observatory-nav" aria-label="Observatory views">
          {([['overview','Live overview'],['configuration','Performance settings'],['stress','Stress lab'],['maintenance','Maintenance']] as const).map(([id,label]) =>
            <button type="button" key={id} aria-current={observatoryView===id?'page':undefined} onClick={()=>setObservatoryView(id)}>{label}
              {id==='configuration' && drafts.size>0 ? <span>{drafts.size}</span> : null}
              {id==='maintenance' && current.status.pendingRestart?.length ? <span>{current.status.pendingRestart.length}</span> : null}
            </button>)}
        </nav>
        <dl className="ta-observatory-context" aria-label="Performance configuration status" hidden={observatoryView==='overview'||observatoryView==='stress'}>
          <div><dt>Configuration target</dt><dd>{data?.envAuthority?.enabled?'Deployment environment':'Instance settings'}</dd></div>
          <div><dt>Controls available</dt><dd>{categories.reduce((count,category)=>count+category.settings.filter(editableHere).length,0)}</dd></div>
          <div data-attention={!!current.status.pendingRestart?.length}><dt>Restart status</dt><dd>{current.status.pendingRestart?.length?current.status.pendingRestart.length+' pending':'Up to date'}</dd></div>
        </dl>
        <div className="ta-observatory-page" hidden={observatoryView!=='overview'}>
          <RuntimeMetricsPanel active={observatoryView==='overview'} dashboard />
        </div>
        <div className="ta-observatory-page" hidden={observatoryView!=='stress'}>
          <AdminStressTest active={observatoryView==='stress'} blocked={working || !!drafts.size || pending !== null || pendingBatch !== null} />
        </div>
        <div className="ta-observatory-page ta-observatory-maintenance" hidden={observatoryView!=='maintenance'}>
          <h2>Backend maintenance</h2>
          <p className="ta-config-copy">Save or discard changes before restarting. The restart must be supported by this instance's supervisor.</p>
          {current.status.pendingRestart?.length ? <div className="ta-observatory-pending"><h3>Saved changes awaiting restart</h3><ul>{current.status.pendingRestart.filter(key=>performanceKeys.has(key)&&settingsByKey.has(key)).map(key=><li key={key}>{settingsByKey.get(key)?.label}</li>)}</ul>{current.status.pendingRestart.some(key=>!performanceKeys.has(key)||!settingsByKey.has(key))?<p className="ta-config-copy">Other instance settings also require a restart. Review the Configuration Centre for details.</p>:null}</div> : <p className="ta-config-copy">No settings are waiting for restart.</p>}
          <AdminBackendRestart blocked={working || !!drafts.size || pending !== null || pendingBatch !== null} />
        </div>
      </> : <dl className="ops-band" aria-label="Configuration context">
        <div><dt>Area in view</dt><dd>{areaName}</dd></div>
        <div><dt>Change destination</dt><dd>{data?.envAuthority?.enabled ? 'Deployment environment has priority' : 'Instance settings'}</dd></div>
        <div><dt>Restart</dt><dd>{current.status.pendingRestart?.length ? 'Saved settings are waiting for an instance restart.' : 'No settings waiting for restart'}</dd></div>
      </dl>}
      {feedback && !visible.some(category => category.settings.some(setting => setting.key === feedback.key))
        ? <Notice tone={feedback.ok ? 'good' : 'bad'}>{feedback.message}</Notice> : null}
      <section className="ops-surface" aria-label="Configuration workspace" hidden={observatory && observatoryView!=='configuration'}>
      <div className="ta-config-save-all" data-unsaved={!!drafts.size}>
        <p role="status">{changes.length + invalidDrafts.length} {changes.length + invalidDrafts.length === 1 ? 'unsaved change' : 'unsaved changes'}</p>
        <Button disabled={working || pending !== null || pendingBatch !== null || !changes.length || invalidDrafts.length > 0}
          onClick={() => setPendingBatch(changes)}>Save all</Button>
        {drafts.size ? <Button tone="quiet" disabled={working || pending !== null || pendingBatch !== null}
          onClick={() => { setDrafts(new Map()); setBatchFeedback(null); }}>Discard edits</Button> : null}
      </div>
      {invalidDrafts.length ? <Notice tone="bad">Fix or discard these edits before saving all: {invalidDrafts.join(', ')}.</Notice> : null}
      {batchFeedback ? <Notice tone={batchFeedback.ok ? 'good' : 'bad'}>{batchFeedback.message}</Notice> : null}
      {observatory && (() => {
        const profile = settingsByKey.get('cpu.runtime_profile');
        const threading = settingsByKey.get('cpu.multithreading');
        if (!profile || !threading || !editableHere(profile) || !editableHere(threading) || !profile.allowed?.includes('performance')) return null;
        return <section className="ta-observatory-setting-group ta-stress-boost" aria-label="Performance boost">
          <h3>Performance boost</h3>
          <p className="ta-config-copy">Stage the Performance resource profile and bounded multithreading. Explicit worker and thread counts remain respected. This changes Trycord's runtime policy, not hardware clocks. Save, then restart if required; select Core or Feather and change multithreading back to reverse it.</p>
          <Button tone="quiet" disabled={working || !!drafts.size || pending !== null || pendingBatch !== null || (profile.value === 'performance' && threading.value === true)}
            onClick={() => { setBatchFeedback(null); setDrafts(new Map<string,Draft>([
              ...(profile.value === 'performance' ? [] : [['cpu.runtime_profile','performance'] as [string,Draft]]),
              ...(threading.value === true ? [] : [['cpu.multithreading',true] as [string,Draft]]),
            ])); }}>Stage performance boost</Button>
        </section>;
      })()}
      <div className="ta-config-filter">
        {!observatory ? <div className="ui-field">
          <label htmlFor="ta-config-area">Configuration area</label>
          <select id="ta-config-area" className="ui-input" value={visibleArea || '__all'} onChange={event => { setSelected(event.currentTarget.value); setQuery(''); }}>
            <option value="__all">All areas</option>
            {configurationGroups.map(group => {
              const entries=group.ids.flatMap(id=>categories.filter(category=>category.id===id));
              return entries.length ? <optgroup key={group.label} label={group.label}>
                {entries.map(category => <option key={category.id} value={category.id}>{category.label}</option>)}
              </optgroup> : null;
            })}
            {categories.filter(category=>!groupedAreas.has(category.id))
              .map(category=><option key={category.id} value={category.id}>{category.label}</option>)}
          </select>
        </div> : null}
        <div className="ui-field">
          <label htmlFor="ta-config-query">Find settings</label>
          <input id="ta-config-query" type="search" className="ui-input" value={query} placeholder="Search by name or purpose"
            onChange={event => setQuery(event.currentTarget.value)} />
        </div>
        <p className="ta-config-results" role="status">{shownCount} {shownCount === 1 ? 'setting' : 'settings'} in view</p>
        {!observatory && flagChoices.size > 0 && visibleArea !== 'features' ? <Button tone="quiet" onClick={() => { setSelected('features'); setQuery(''); }}>
          Features and availability
        </Button> : null}
      </div>
      {basic && !selected && !needle ? <p className="ta-config-copy">Choose an area or search to see its complete settings.</p> : null}
      {visibleArea === 'features' && !flagChoices.has('activities.relayPractice')
        ? <p className="ta-config-copy">This backend does not report Relay controls. Update the connected instance if you expect Relay here.</p> : null}
      {visible.length === 0 ? <LoadState empty="No settings match this filter." /> : null}
      {visible.map(category => {
        const local = category.settings;
        const games = new Map<string, { name: string; settings: Setting[] }>();
        const global: Setting[] = [];
        const rest = local.filter(setting => {
          if (category.id !== 'features') return true;
          const group = activityGroup(setting);
          if (group) {
            const game = games.get(group.id) ?? { name: group.name, settings: [] };
            game.settings.push(setting);
            games.set(group.id, game);
            return false;
          }
          if (setting.activitySwitch === 'global' && dashboardActivitySwitch(setting) ||
              activityAvailabilityKeys.has(setting.key)) {
            global.push(setting);
            return false;
          }
          return true;
        });
        const highlighted = category.id === 'features' ? rest.filter(setting => communityFeatureKeys.has(setting.key)) : [];
        const ordinary = highlighted.length ? rest.filter(setting => !communityFeatureKeys.has(setting.key)) : rest;
        const editable = ordinary.filter(editableHere);
        const infoOnly = ordinary.filter(setting => !editableHere(setting));
        const rows = (items: Setting[]) => items.length ? <ul className="ta-config-list">{items.map(setting => {
          const locked = setting.key === 'dashboard.mode' || !!data?.deploymentOnly?.includes(setting.key);
          const value = showValue(setting);
          const modeStatus = setting.activitySwitch === 'mode' ? availabilityLabel(setting) : '';
          return <li key={setting.key} className="ta-config-row">
            {editableHere(setting) && value !== undefined ? <SettingEditor key={JSON.stringify([value, setting.source])} setting={setting}
              value={value} {...editorDraft(setting, value)} submit={submit} busy={working || pending !== null || pendingBatch !== null} />
              : <ReadOnlySetting setting={setting} deploymentOnly={locked} />}
            {modeStatus && modeStatus !== 'Off' && modeStatus !== 'Available' ?
              <p className="ta-config-copy">Unavailable: {modeStatus}</p> : null}
            {feedback?.key === setting.key ? <Notice tone={feedback.ok ? 'good' : 'bad'}>{feedback.message}</Notice> : null}
          </li>;
        })}</ul> : null;
        return <section className="ops-section ta-config-section" key={category.id} aria-label={category.label}>
          <div className="ta-config-section-head">
            <h2 className="ops-section-title">{category.id === 'features' && ['features', 'activities'].includes(routeArea ?? '')
              ? 'Feature switches' : category.label}</h2>
            <span>{local.length} {local.length === 1 ? 'setting' : 'settings'}</span>
          </div>
          {!observatory && category.id === 'limits' && visibleArea === 'limits' ? <>
            <RuntimeMetricsPanel />
            <AdminBackendRestart blocked={working || !!drafts.size || pending !== null || pendingBatch !== null} />
          </> : null}
          {category.id === 'storage' && credentialsAvailable ? <p className="ta-config-copy"><Link to="/admin/credentials/storage">Manage storage credentials</Link></p> : null}
          {highlighted.length ? <section className="ta-config-core-features" aria-label="Community and messaging">
            <h3 className="ops-section-title">Community and messaging</h3>
            {rows(highlighted)}
          </section> : null}
          {global.length || games.size ? <section className="ta-config-activities" aria-label="Activities availability">
            <h3 className="ops-section-title">Activities</h3>
            {global.length ? <details className="ta-config-game" open={needle ? true : undefined}>
              <summary>Shared availability</summary>{rows(global)}
            </details> : null}
            {Array.from(games, ([id, game]) => {
              const master = game.settings.find(isGameSwitch) ?? [...flagChoices.values()].find(setting =>
                isGameSwitch(setting) && activityGroup(setting)?.id === id);
              const options = game.settings.filter(setting => setting !== master);
              const enabled = master ? showValue(master) : undefined;
              return <GameSettings key={id} name={game.name} search={needle} status={availabilityLabel(master, true)} controls={master ?
                <div className="ta-config-game-switch">
                  {editableHere(master) && typeof enabled === 'boolean'
                    ? <SettingEditor key={JSON.stringify([enabled, master.source])} setting={master} value={enabled}
                        {...editorDraft(master, enabled)} submit={submit} busy={working || pending !== null || pendingBatch !== null} compact />
                    : <span aria-label={master.label} title={master.lockedReason || 'Managed by deployment'}>
                        {enabled === true ? 'On' : enabled === false ? 'Off' : 'Unavailable'} · Read only
                      </span>}
                  {feedback?.key === master.key ? <Notice tone={feedback.ok ? 'good' : 'bad'}>{feedback.message}</Notice> : null}
                </div> : null}>{rows(options)}</GameSettings>;
            })}
          </section> : null}
          {observatory && category.id==='limits' ? <div className="ta-observatory-settings">
            {performanceGroups.map(group=> {
              const items=ordinary.filter(setting=>group.keys.some(key=>key===setting.key));
              return items.length ? <section key={group.title} className="ta-observatory-setting-group" aria-label={group.title}>
                <header><h3>{group.title}</h3><span>{items.length}</span><p>{group.description}</p></header>
                {rows(items)}
              </section> : null;
            })}
            {ordinary.some(setting=>!performanceKeys.has(setting.key)) ? <section className="ta-observatory-setting-group" aria-label="Other limits"><header><h3>Other limits</h3></header>{rows(ordinary.filter(setting=>!performanceKeys.has(setting.key)))}</section> : null}
          </div> : rows(basic ? editable : ordinary)}
          {basic && infoOnly.length ? <details className="ta-config-delegated" open={needle ? true : undefined}>
            <summary>Host-managed and read-only settings ({infoOnly.length})</summary>{rows(infoOnly)}
          </details> : null}
        </section>;
      })}
      </section>
      <Dialog open={pendingBatch !== null} title="Save all changes?"
        description="Review the settings to be saved across all Configuration Centre sections."
        onClose={() => setPendingBatch(null)} actions={<>
          <Button tone="quiet" onClick={() => setPendingBatch(null)}>Cancel</Button>
          <Button tone="primary" onClick={() => { if (pendingBatch) void applyBatch(pendingBatch); }}>Confirm save all</Button>
        </>}>
        {pendingBatch ? <>
          <ul className="ta-config-batch-review">
            {pendingBatch.map(({setting, value}) => <li key={setting.key}>
              <strong>{setting.label}:</strong>{' '}
              {typeof value === 'boolean' ? value ? 'On' : 'Off' : Array.isArray(value) ? value.join(', ') || 'No entries' : String(value) || 'Not set'}
              {setting.description && (setting.consequential || sensitiveAction.has(setting.key))
                ? <p className="ta-config-copy">{setting.description}</p> : null}
            </li>)}
          </ul>
          {pendingBatch.some(({setting}) => setting.writesOnSave === 'deployment environment')
            ? <p className="ta-config-warn">Some changes write to the deployment environment.</p> : null}
          {pendingBatch.some(({setting}) => setting.key.startsWith('retention.'))
            ? <p className="ta-config-warn">Shorter retention can permanently remove older records.</p> : null}
          {pendingBatch.some(({setting}) => setting.key === 'storage.provider')
            ? <p className="ta-config-warn">Changing storage providers does not copy files you already uploaded.</p> : null}
          {pendingBatch.some(({setting}) => setting.restartRequired)
            ? <p className="ta-config-warn">Some changes need a restart before they take effect.</p> : null}
        </> : null}
      </Dialog>
      <Dialog open={pending !== null} title={pending?.kind === 'reset' ? 'Reset setting?' : 'Save this change?'}
        description={pending?.kind === 'reset'
          ? 'Remove the saved override for ' + pending.setting.label + '. The instance will fall back to its configured default.'
          : pending?.setting.label + ' affects how this instance runs. Review before applying.'}
        onClose={() => setPending(null)} actions={<>
          <Button tone="quiet" onClick={() => setPending(null)}>Cancel</Button>
          <Button tone={pending?.kind === 'reset' ? 'danger' : 'primary'} onClick={() => { if (pending) void apply(pending); }}>
            {pending?.kind === 'reset' ? 'Reset setting' : 'Confirm save'}
          </Button>
        </>}>
        {pending?.setting.description ? <p className="ta-config-copy">{pending.setting.description}</p> : null}
        {pending?.setting.writesOnSave === 'deployment environment' ? <p className="ta-config-warn">
          This {pending.kind === 'reset' ? 'removes the configured environment variable' : 'writes to the deployment environment'}.
        </p> : null}
        {pending?.setting.key.startsWith('retention.') ? <p className="ta-config-warn">Shorter retention can permanently remove older records.</p> : null}
        {pending?.setting.key === 'storage.provider' ? <p className="ta-config-warn">
          The new provider needs its own configuration. Changing providers does not copy files you already uploaded.
        </p> : null}
        {pending?.setting.restartRequired ? <p className="ta-config-warn">A restart is needed before this change takes effect.</p> : null}
      </Dialog>
    </> : null}
  </div>;
}
