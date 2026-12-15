import { useState, type FormEvent } from 'react';
import { request } from '../platform/api';
import { Button, Notice } from '../ui/primitives';
import { Dialog } from '../ui/overlays';
import { AdminVoiceDiagnostics } from './AdminVoiceDiagnostics';
import { LoadState, PageLink, readable, useRead } from './PageDirectory';
import './admin-operations.css';
import './admin-voice-settings.css';

const path = '/api/admin/voice/settings';
const providers = { mesh: 'Self-hosted mesh', cloudflare: 'Cloudflare Realtime', sfu: 'Third-party SFU' } as const;
type Provider = keyof typeof providers;
type Value = boolean | number | string | string[];
type Draft = boolean | string;
type Setting = {
  key: string; label: string; description?: string; type: string; value?: unknown; env?: string;
  source?: string; seededFrom?: string; locked?: boolean; lockedReason?: string;
  allowed?: string[] | null; min?: number | null; max?: number | null; consequential?: boolean;
  writesOnSave?: string; pendingRestart?: boolean; restartRequired?: boolean; set?: boolean; readable?: boolean | null;
};
type Catalogue = { owner: string; settings: Setting[]; status?: { pendingRestart?: string[] } };
type Pending = { kind: 'save'; values: Record<string, Value>; labels: string[]; confirm: boolean }
  | { kind: 'reset'; setting: Setting };
const read = (signal: AbortSignal) => request<Catalogue>('GET', path, { signal });
const shared = new Set(['voice.enabled', 'voice.provider', 'voice.screenSharing', 'voice.camera', 'voice.stageChannels']);
const managedCredentials = new Set(['voice.mesh.stunkey', 'voice.cloudflare.appSecret', 'voice.sfu.token', 'voice.sfu.turnCredential']);

function providerName(value: string) {
  return Object.hasOwn(providers, value) ? providers[value as Provider] : value;
}

function sourceName(source?: string) {
  if (source === 'environment') return 'Deployment environment';
  if (source === 'instance') return 'Instance override';
  if (source?.startsWith('default (')) return 'Default' + source.slice(7);
  return 'Default';
}

function initial(setting: Setting): Draft {
  if (setting.type === 'secret') return '';
  if (setting.type === 'boolean') return setting.value === true;
  if (Array.isArray(setting.value)) return setting.value.join(', ');
  return typeof setting.value === 'number' || typeof setting.value === 'string' ? String(setting.value) : '';
}

function convert(setting: Setting, input: Draft): Value {
  if (setting.type === 'boolean' && typeof input === 'boolean') return input;
  if (typeof input !== 'string') throw new Error('Choose a valid value for ' + setting.label + '.');
  if (setting.type === 'integer') {
    const number = Number(input);
    if (!input.trim() || !Number.isSafeInteger(number) || (setting.min != null && number < setting.min)
       || (setting.max != null && number > setting.max)) throw new Error('Choose a whole number within range for ' + setting.label + '.');
    return number;
  }
  if (setting.type === 'list') return input.split(/[,\n]/).map(value => value.trim()).filter(Boolean);
  if (setting.type === 'string' && (!setting.allowed || setting.allowed.includes(input))) return input;
  throw new Error('Choose a valid value for ' + setting.label + '.');
}

function editable(setting: Setting) {
  return !setting.locked && ['boolean', 'integer', 'list', 'string'].includes(setting.type);
}

function resettable(setting: Setting) {
  return editable(setting) && (setting.source === 'instance' || setting.source?.startsWith('default (stored')
    || (setting.writesOnSave === 'deployment environment' && setting.source?.startsWith('environment')));
}

function Editor({ setting, value, disabled, update, reset, pendingRestart, credentialLink }: {
  setting: Setting; value: Draft; disabled: boolean; update: (value: Draft) => void; reset: () => void; pendingRestart: boolean; credentialLink?: boolean;
}) {
  const id = 'av-' + setting.key;
  const secret = setting.type === 'secret';
  const unavailable = !editable(setting);
  return <div className="av-setting">
    <div>
      {secret || unavailable ? <strong>{setting.label}</strong> : <label htmlFor={id}>{setting.label}</label>}
      {setting.description ? <p className="tp-description" id={id + '-help'}>{setting.description}</p> : null}
      <p className="av-source">
        <span>{sourceName(setting.source)}</span>
        {pendingRestart ? <strong>Restart pending</strong> : setting.restartRequired ? <span>Requires restart</span> : null}
        {setting.seededFrom && setting.source !== 'environment' ? <span>Seed: {setting.seededFrom}</span> : null}
      </p>
    </div>
    <div className="av-field">
      {secret ? <><p className="tp-meta">
        {setting.source === 'environment' ? 'Set in deployment' : setting.set && setting.readable === false
          ? 'Stored credential is unreadable' : setting.set ? 'Credential is set' : 'Credential is not set'}.
        {' '}{setting.source === 'environment' ? 'Change it on the deployment host.' : 'The saved value is never shown.'}
      </p>{credentialLink && managedCredentials.has(setting.key) && setting.source !== 'environment' && !setting.locked
        ? <PageLink to={'/admin/credentials/voice?edit=' + encodeURIComponent(setting.key)}>
          {setting.set ? 'Replace credential' : 'Add credential'}
        </PageLink> : null}</> : unavailable ? <p className="tp-meta">{setting.type === 'boolean' ? (value ? 'On' : 'Off') : value || 'Not set'}</p>
        : setting.type === 'boolean' ? <input id={id} type="checkbox" role="switch" className="ui-switch-input" checked={value === true}
            aria-describedby={setting.description ? id + '-help' : undefined} disabled={disabled}
            onChange={event => update(event.target.checked)} />
        : setting.allowed?.length ? <select id={id} value={String(value)} className="ui-input"
            aria-describedby={setting.description ? id + '-help' : undefined} disabled={disabled}
            onChange={event => update(event.target.value)}>
            {setting.allowed.map(option => <option value={option} key={option}>
              {setting.key === 'voice.provider' ? providerName(option) : option}
            </option>)}
          </select>
        : <input id={id} className="ui-input" type={setting.type === 'integer' ? 'number' : 'text'}
            min={setting.min ?? undefined} max={setting.max ?? undefined} step={setting.type === 'integer' ? 1 : undefined}
            placeholder={setting.type === 'list' ? 'Separate entries with commas' : undefined}
            aria-describedby={setting.description ? id + '-help' : undefined} disabled={disabled}
            value={String(value)} onChange={event => update(event.target.value)} />}
      {setting.lockedReason ? <p className="tp-meta">{setting.lockedReason}</p> : null}
      {!unavailable && !secret ? <p className="tp-meta">Saves to {setting.writesOnSave || 'instance settings'}</p> : null}
      {resettable(setting) ? <Button tone="quiet" disabled={disabled} onClick={reset}
        aria-label={'Reset ' + setting.label}>Reset</Button> : null}
    </div>
  </div>;
}

export function AdminVoiceSettings({ basic = false, credentialsAvailable = false }: { basic?: boolean; credentialsAvailable?: boolean } = {}) {
  const resource = useRead(read, []);
  const [draft, setDraft] = useState<Record<string, Draft>>({});
  const [tab, setTab] = useState<Provider | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const rows = resource.data?.owner === 'admin.voice' && Array.isArray(resource.data.settings)
    ? resource.data.settings.filter(setting => typeof setting?.key === 'string' && setting.key.startsWith('voice.')) : [];
  const basicVoice = new Set(['voice.enabled', 'voice.screenSharing', 'voice.camera', 'voice.stageChannels']);
  const changed = rows.filter(setting => (!basic || basicVoice.has(setting.key)) && editable(setting) && Object.hasOwn(draft, setting.key)
    && draft[setting.key] !== initial(setting));
  const activeSetting = rows.find(row => row.key === 'voice.provider');
  const currentProvider = String(activeSetting?.value || '');
  const picked = String(draft['voice.provider'] ?? currentProvider);
  const shown = tab ?? (Object.hasOwn(providers, picked) ? picked as Provider : 'mesh');
  const sharedRows = rows.filter(setting => shared.has(setting.key) && (!basic || basicVoice.has(setting.key)));
  const providerRows = rows.filter(setting => setting.key.startsWith('voice.' + shown + '.'));
  const legacyRows = rows.filter(setting => !shared.has(setting.key) && !Object.keys(providers)
    .some(provider => setting.key.startsWith('voice.' + provider + '.')));

  async function apply(operation: Pending) {
    if (busy) return;
    setBusy(true);
    setError('');
    setFeedback('');
    try {
      if (operation.kind === 'reset') {
        await request('DELETE', path + '/' + encodeURIComponent(operation.setting.key));
        setDraft(previous => {
          const next = { ...previous };
          delete next[operation.setting.key];
          return next;
        });
      } else {
        const body = operation.confirm ? { ...operation.values, __confirm: true } : operation.values;
        await request('PUT', path, { body });
        setDraft({});
      }
      setPending(null);
      setFeedback(operation.kind === 'save' ? 'Voice settings saved.' : operation.setting.label + ' reset.');
      resource.retry();
    } catch (failure) {
      setError(readable(failure));
    } finally {
      setBusy(false);
    }
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || pending || !changed.length) return;
    setError('');
    setFeedback('');
    try {
      const values = Object.fromEntries(changed.map(setting => [setting.key, convert(setting, draft[setting.key] as Draft)]));
      const confirm = changed.some(setting => setting.consequential || setting.writesOnSave === 'deployment environment');
      const operation: Pending = { kind: 'save', values, labels: changed.map(setting => setting.label), confirm };
      if (confirm) setPending(operation);
      else void apply(operation);
    } catch (failure) { setError(readable(failure)); }
  }

  function editors(group: Setting[]) {
    return group.map(setting => <Editor key={setting.key} setting={setting}
      credentialLink={credentialsAvailable && !busy && changed.length === 0}
      pendingRestart={!!setting.pendingRestart || resource.data?.status?.pendingRestart?.includes(setting.key) === true}
      value={draft[setting.key] ?? initial(setting)} disabled={busy}
      update={value => {
        if (setting.key === 'voice.provider') setTab(null);
        setDraft(previous => ({ ...previous, [setting.key]: value }));
      }} reset={() => { setError(''); setPending({ kind: 'reset', setting }); }} />);
  }

  const voiceEnabled = rows.find(row => row.key === 'voice.enabled')?.value;
  const restartPending = rows.some(row => row.pendingRestart || resource.data?.status?.pendingRestart?.includes(row.key));
  return <div className="av-settings ops-workspace">
    <LoadState waiting={resource.waiting ? 'Loading voice settings…' : false} error={resource.error} retry={resource.retry} />
    {feedback ? <Notice tone="good">{feedback}</Notice> : null}
    {error && !pending ? <Notice tone="bad">{error}</Notice> : null}
    {!resource.waiting && !resource.error && !rows.length ? <Notice>No canonical voice settings were reported.</Notice> : null}
    {rows.length ? <>
      <dl className="ops-band" aria-label="Saved voice configuration">
        <div><dt>Voice access</dt><dd>{voiceEnabled === true ? 'Enabled' : voiceEnabled === false ? 'Off' : 'Not reported'}</dd></div>
        <div><dt>Configured provider</dt><dd>{currentProvider ? providerName(currentProvider) : 'Not reported'}</dd></div>
        <div><dt>Change status</dt><dd>{restartPending ? 'Waiting for restart' : 'No restart pending'}</dd></div>
      </dl>
      <form className="ops-surface" onSubmit={save} aria-busy={busy}>
        <section className="ops-section" aria-label="Voice access and provider">
          <h2 className="ops-section-title">Access and routing</h2>
          <p className="ops-section-subtitle">Set the voice access policy and pick the provider for future calls. Saving does not test connectivity or restart the relay.</p>
          {editors(sharedRows)}
          {basic ? <p className="tp-meta">Use Advanced to change the provider, relay limits or connection details.</p> : null}
        </section>
        {!basic ? <section className="ops-section" aria-label="Provider settings">
          <div className="av-provider-head">
            <div>
              <p className="av-kicker">{shown === picked ? 'Provider selected above' : 'Inspecting alternate provider'}</p>
              <h2 className="ops-section-title">{providerName(shown)}</h2>
              <p className="ops-section-subtitle">{shown === picked
                ? 'Only this provider’s connection fields are in view.'
                : 'Edits here do not change which provider handles calls.'}</p>
            </div>
            <details className="av-provider-inspection">
              <summary>Inspect another provider</summary>
              <div className="ops-tabs" role="group" aria-label="Provider configuration">
                {Object.entries(providers).map(([id, label]) => <Button key={id} tone="quiet" disabled={busy}
                  aria-pressed={id === shown} onClick={() => setTab(id === picked ? null : id as Provider)}>{label}</Button>)}
              </div>
            </details>
          </div>
          {providerRows.length ? editors(providerRows) : <p className="tp-meta">No settings reported for this provider.</p>}
        </section> : null}
        {!basic && legacyRows.length ? <details className="ops-section">
          <summary>Show superseded settings</summary>{legacyRows.map(row => <Editor key={row.key} setting={{ ...row, locked: true }}
            value={initial(row)} disabled update={() => {}} reset={() => {}} pendingRestart={!!row.pendingRestart} />)}</details> : null}
        {!basic ? <AdminVoiceDiagnostics key={currentProvider} publishing={busy || changed.length > 0} /> : null}
        <div className="ops-actions av-actions">
          <span className="tp-meta" role="status">{changed.length ? changed.length + ' unsaved ' + (changed.length === 1 ? 'change' : 'changes') : 'No unsaved changes'}</span>
          {changed.length ? <Button tone="quiet" disabled={busy} onClick={() => { setDraft({}); setTab(null); setError(''); }}>Discard edits</Button> : null}
          <Button type="submit" disabled={!changed.length || busy}>{busy ? 'Saving…' : 'Save voice settings'}</Button>
        </div>
      </form>
    </> : null}
    {pending ? <Dialog open title={pending.kind === 'save' ? 'Apply voice configuration changes?' : 'Reset ' + pending.setting.label + '?'}
      description={pending.kind === 'save' ? 'These changes may affect voice access or deployment configuration.'
        : pending.setting.writesOnSave === 'deployment environment'
          ? 'This removes the deployment override and returns the setting to its fallback.'
          : 'This removes the saved override and returns the setting to its deployment value or default.'}
      onClose={() => { if (!busy) { setPending(null); setError(''); } }} actions={<>
        <Button tone="quiet" disabled={busy} onClick={() => { setPending(null); setError(''); }}>Cancel</Button>
        <Button tone="danger" disabled={busy} onClick={() => void apply(pending)}>
          {pending.kind === 'save' ? 'Confirm changes' : 'Reset setting'}
        </Button></>}>
      {pending.kind === 'save' ? <ul>{pending.labels.map(label => <li key={label}>{label}</li>)}</ul> : null}
      {error ? <Notice tone="bad">{error}</Notice> : null}
    </Dialog> : null}
  </div>;
}
