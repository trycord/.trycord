import { useRef, useState, type FormEvent } from 'react';
import { ApiError, request } from '../platform/api';
import type { AdminSettings, Setting } from '../platform/platformAdminApi';
import { Dialog } from '../ui/overlays';
import { Link } from '../ui/Link';
import { Button, Notice } from '../ui/primitives';
import { LoadState, useRead } from './PageDirectory';
import './admin-operations.css';
import './admin-mail-settings.css';

const path = '/api/admin/mail';
type Value = string | number | boolean;
type Draft = Record<string, Value>;
type ProviderField = { key: string; label: string; secret?: boolean; placeholder?: string };
type Provider = { mode: string; label: string; summary: string; settings: ProviderField[]; secrets: string[] };
type Secret = { source?: string; set?: boolean; readable?: boolean | null };
type MailStatus = { ready: boolean; problems?: string[]; secrets?: Record<string, Secret> };
type Check = { ok: boolean; problems?: string[] };
type Mail = { current: string; providers: Provider[]; validation?: Check; status: MailStatus; capabilities?: { testExpectedMode?: boolean } };
type Resource = { mail: Mail; schema: Map<string, Setting & Secret> };
type Phase = 'save' | 'check' | 'reload' | 'test' | null;
const labels: Record<string, string> = { disabled: 'Off', smtp: 'SMTP', deomail: 'DeoMail', resend: 'Resend', api: 'Custom HTTP API' };
const order = ['disabled', 'smtp', 'deomail', 'resend', 'api'];
const basic = new Set(['mail.from', 'mail.moderationNotices', 'mail.smtpHost', 'mail.smtpPort', 'mail.smtpUser', 'mail.apiEndpoint']);
const sender = { key: 'mail.from', label: 'From address', placeholder: 'Trycord <mail@example.com>' };
const moderationNotices = { key: 'mail.moderationNotices', label: 'Email account moderation notices' };

function name(provider: Provider) { return labels[provider.mode] || provider.label; }
function secret(field: ProviderField, provider: Provider) { return field.secret || provider.secrets.includes(field.key); }
function fields(provider: Provider) {
  return provider.mode === 'disabled' ? [] : [sender, moderationNotices, ...provider.settings.filter(field => field.key !== sender.key)];
}
function initialValue(setting: Setting): Value {
  return typeof setting.value === 'boolean' || typeof setting.value === 'number' || typeof setting.value === 'string'
    ? setting.value : '';
}
async function load(signal?: AbortSignal): Promise<Resource> {
  const [mail, settings] = await Promise.all([
    request<Mail>('GET', path, { signal }),
    request<AdminSettings>('GET', '/api/admin/settings', { signal }),
  ]);
  const schema = new Map<string, Setting & Secret>();
  for (const setting of settings.categories.flatMap(category => category.settings)) {
    if (setting.key.startsWith('mail.')) schema.set(setting.key, setting);
  }
  return { mail, schema };
}
function errorText(error: unknown, hidden: string[] = []) {
  if (!(error instanceof ApiError)) return 'The server did not confirm the changes. Reload the saved settings before trying again.';
  if (error.code === 'ENV_FILE_UNWRITABLE') {
    return 'The deployment settings file could not be written. Some changes may already be stored. Reload before trying again.';
  }
  if (error.status >= 500) return 'The server could not complete this request. Reload the saved settings before trying again.';
  return hidden.filter(Boolean).flatMap(value => [value, value.trim()]).filter(Boolean)
    .reduce((message, item) => message.split(item).join('[credential hidden]'), error.message);
}

export function AdminMailSettings({ credentialsAvailable = false }: { credentialsAvailable?: boolean } = {}) {
  const resource = useRead(load, []);
  return <div className="tam-view">
    <LoadState waiting={resource.waiting && 'Reading mail settings…'} error={resource.error} retry={resource.retry} />
    {resource.data ? <Editor initial={resource.data} credentialsAvailable={credentialsAvailable} /> : null}
  </div>;
}

function Editor({ initial, credentialsAvailable }: { initial: Resource; credentialsAvailable: boolean }) {
  const [resource, setResource] = useState(initial);
  const [chosen, setChosen] = useState(initial.mail.current);
  const [panel, setPanel] = useState<'edit' | 'checks'>('edit');
  const [values, setValues] = useState<Draft>({});
  const [replacements, setReplacements] = useState<Record<string, string>>({});
  const [phase, setPhase] = useState<Phase>(null);
  const [pending, setPending] = useState<Draft | null>(null);
  const [failure, setFailure] = useState('');
  const [notice, setNotice] = useState('');
  const [needsReload, setNeedsReload] = useState(false);
  const [recipient, setRecipient] = useState('');
  const [testRecipient, setTestRecipient] = useState<string | null>(null);
  const [testError, setTestError] = useState('');
  const [testResult, setTestResult] = useState('');
  const busy = useRef(false);

  const { mail, schema } = resource;
  const providers = [...mail.providers].sort((a, b) => (order.indexOf(a.mode) + 1 || 99) - (order.indexOf(b.mode) + 1 || 99));
  const active = providers.find(provider => provider.mode === mail.current);
  const selected = providers.find(provider => provider.mode === chosen);
  const supportedFields = selected ? fields(selected).filter(field => schema.has(field.key)) : [];
  const standard = supportedFields.filter(field => basic.has(field.key) || secret(field, selected!));
  const advanced = supportedFields.filter(field => !standard.includes(field));
  const modeLocked = schema.get('mail.mode')?.locked || !schema.has('mail.mode');
  const deploymentDetails = ['mail.mode', ...supportedFields.map(field => field.key)].flatMap(key => {
    const row = schema.get(key);
    return row && (row.env || row.seededFrom || row.locked || row.pendingRestart
      || row.writesOnSave === 'deployment environment') ? [row] : [];
  });
  const changes: Draft = {};
  if (chosen !== mail.current && !modeLocked) changes['mail.mode'] = chosen;
  for (const field of supportedFields) {
    const setting = schema.get(field.key)!;
    if (setting.locked) continue;
    const value = values[field.key];
    if (selected && secret(field, selected)) {
      if (credentialsAvailable) continue;
      const replacement = replacements[field.key];
      if (replacement && replacement.trim() && credentialState(field.key).source !== 'environment') changes[field.key] = replacement;
    } else if (value !== undefined && String(value) !== String(initialValue(setting))) {
      changes[field.key] = setting.type === 'integer' && String(value).trim() ? Number(value) : value;
    }
  }
  const dirty = Object.keys(changes).length > 0;
  const valid = mail.validation?.ok ?? mail.status.ready;
  const problems = mail.validation?.problems ?? mail.status.problems ?? [];
  const smtpCheck = mail.current === 'smtp';
  const canTest = mail.capabilities?.testExpectedMode === true && !!active && mail.current !== 'disabled' && valid && !dirty && !needsReload;
  const validRecipient = /^[^@\s<>,]+@[^@\s<>.,]+(?:\.[^@\s<>.,]+)+$/.test(recipient.trim());

  function credentialState(key: string) {
    const setting = schema.get(key);
    return mail.status.secrets?.[key] ?? { set: setting?.set, source: setting?.source, readable: setting?.readable };
  }
  function select(mode: string) {
    setChosen(mode);
    setRecipient(''); setTestError(''); setTestResult('');
    const from = values['mail.from'];
    const discarding = Object.keys(changes).some(key => key !== 'mail.from' && key !== 'mail.mode');
    setValues(from === undefined ? {} : { 'mail.from': from });
    setReplacements({}); setNotice(discarding ? 'Unsaved options for the previous provider were discarded.' : ''); setFailure('');
  }
  function discard() {
    setRecipient(''); setTestError(''); setTestResult('');
    setChosen(mail.current); setValues({}); setReplacements({}); setFailure(''); setNotice('Unsaved changes discarded.');
  }
  function save(event: FormEvent) {
    event.preventDefault();
    if (busy.current || needsReload || !dirty || !selected) return;
    if (Object.entries(changes).some(([key, value]) => {
      const field = schema.get(key);
      return field?.type === 'integer' && (typeof value !== 'number' || !Number.isSafeInteger(value)
        || (field.min != null && value < field.min) || (field.max != null && value > field.max));
    })) {
      setFailure('Enter a whole number within the allowed range.'); return;
    }
    void apply(changes, false);
  }
  async function apply(entries: Draft, confirmed: boolean) {
    if (busy.current) return;
    if (!confirmed && Object.keys(entries).some(key => key === 'mail.mode' || schema.get(key)?.consequential
      || schema.get(key)?.writesOnSave === 'deployment environment')) {
      setPending(entries); setFailure(''); return;
    }
    busy.current = true;
    setPhase('save'); setFailure(''); setNotice(''); setTestResult('');
    const hidden = Object.values(replacements);
    try {
      await request('PUT', '/api/admin/settings', { body: { ...entries, ...(confirmed ? { __confirm: true } : {}) } });
      setPending(null); setValues({}); setReplacements({}); setNeedsReload(true);
      try {
        const updated = await load();
        setResource(updated); setChosen(updated.mail.current); setNeedsReload(false);
        setNotice('Mail settings saved. No email was sent.');
      } catch {
        setFailure('The save was accepted, but the current configuration could not be read. Reload to verify it.');
      }
    } catch (error) {
      setFailure(errorText(error, hidden));
      if (!(error instanceof ApiError) || error.status >= 500 || error.status === 409) {
        setPending(null); setReplacements({}); setNeedsReload(true);
      }
    } finally { busy.current = false; setPhase(null); }
  }
  async function check() {
    if (busy.current || dirty || needsReload || mail.current === 'disabled') return;
    busy.current = true; setPhase('check'); setFailure(''); setNotice('');
    try {
      const result = await request<Check & { status: MailStatus; mode: string }>('POST', path + '/validate');
      if (result.mode !== mail.current) {
        setNeedsReload(true); setFailure('The active provider changed. Reload to review its saved settings.'); return;
      }
      setResource(previous => ({ ...previous, mail: { ...previous.mail, status: result.status, validation: result } }));
      setNotice(result.ok ? 'Configuration passed validation. Delivery was not tested.' : 'The saved configuration needs attention.');
    } catch (error) { setFailure(errorText(error)); }
    finally { busy.current = false; setPhase(null); }
  }
  async function reload() {
    if (busy.current) return;
    busy.current = true; setPhase('reload'); setFailure('');
    try {
      const fresh = await load();
      setResource(fresh); setChosen(fresh.mail.current); setValues({}); setReplacements({}); setNeedsReload(false);
      setNotice('Saved settings reloaded.');
    } catch (error) { setFailure(errorText(error)); }
    finally { busy.current = false; setPhase(null); }
  }
  async function sendTest() {
    if (busy.current || !canTest || testRecipient === null) return;
    busy.current = true; setPhase('test'); setTestError(''); setTestResult('');
    try {
      const result = await request<{ ok: boolean; delivered?: boolean }>('POST', path + '/test', {
        body: { ...(!smtpCheck ? { to: testRecipient } : {}), expectedMode: mail.current },
      });
      if (!result.ok) { setTestError('The provider did not accept the test.'); return; }
      setTestResult(result.delivered === true
        ? 'The provider accepted the test email. Inbox delivery is not confirmed.'
        : smtpCheck ? 'The SMTP relay accepted the connection. No test email was sent.'
        : 'The provider check succeeded. No test email was sent.');
      setTestRecipient(null); setRecipient('');
    } catch (error) {
      setTestError(error instanceof ApiError && error.status < 500 ? error.message
        : smtpCheck ? 'The SMTP connection was not confirmed. Try checking again.'
        : 'Test delivery was not confirmed. Check the recipient’s inbox before trying again.');
    } finally { busy.current = false; setPhase(null); }
  }
  function renderField(field: ProviderField) {
    const setting = schema.get(field.key)!;
    const id = 'tam-' + field.key;
    if (selected && secret(field, selected)) {
      const state = credentialState(field.key);
      const locked = setting.locked || state.source === 'environment';
      if (credentialsAvailable) return <div key={field.key} className="tam-field">
        <strong>{field.label}</strong>
        <p>{locked ? 'Managed on the deployment host.' : state.set
          ? state.readable === false ? 'Stored credential is unreadable.' : 'Credential is set.'
          : 'No credential is set for this provider.'}</p>
        {!locked ? <Link to={'/admin/credentials/mail?edit=' + encodeURIComponent(field.key)}>
          {state.set ? 'Replace credential in Service credentials' : 'Add credential in Service credentials'}
        </Link> : null}
      </div>;
      const status = locked ? 'Managed by the deployment. It cannot be changed here.'
        : state.set && state.readable === false ? 'The stored credential cannot be read. Enter a replacement to restore access.'
        : state.set ? 'A credential is saved. Leave this blank to keep it.' : 'No credential is saved. It will never be shown after save.';
      return <div key={field.key} className="tam-field">
        {locked ? <strong>{field.label}</strong> : <label htmlFor={id}>{field.label}</label>}
        {!locked ? <input id={id} type="password" autoComplete="new-password" spellCheck={false} maxLength={4096}
          value={replacements[field.key] || ''} className="ui-input" aria-describedby={id + '-help'}
          onChange={event => setReplacements({ ...replacements, [field.key]: event.target.value })} /> : null}
        <p id={id + '-help'}>{status}</p>
      </div>;
    }
    const value = values[field.key] ?? initialValue(setting);
    return <div key={field.key} className="tam-field">
      <label htmlFor={id}>{field.label}</label>
      {setting.type === 'boolean' ? <input id={id} type="checkbox" role="switch" className="ui-switch-input" checked={value === true} disabled={setting.locked}
        aria-describedby={id + '-help'} onChange={event => setValues({ ...values, [field.key]: event.target.checked })} />
        : <input id={id} className="ui-input" value={String(value)} type={setting.type === 'integer' ? 'number' : 'text'}
          min={setting.min ?? undefined} max={setting.max ?? undefined} step={setting.type === 'integer' ? 1 : undefined}
          autoComplete="off" spellCheck={false} placeholder={field.placeholder} aria-describedby={id + '-help'}
          disabled={setting.locked} onChange={event => setValues({ ...values, [field.key]: event.target.value })} />}
      <p id={id + '-help'}>{setting.lockedReason || setting.description}</p>
    </div>;
  }

  return <>
    <div className="tam-grid ops-workspace">
      <dl className="ops-band" aria-label="Saved mail configuration">
        <div><dt>Active provider</dt><dd>{active ? name(active) : 'Not available'}</dd></div>
        <div><dt>Configuration</dt><dd>{needsReload ? 'Reload required' : mail.current === 'disabled' ? 'Mail delivery is off' : valid ? 'Valid · delivery not tested' : 'Needs attention'}</dd></div>
        <div><dt>Workspace state</dt><dd>{dirty ? 'Unsaved changes' : 'Saved settings'}</dd></div>
      </dl>
      <div className="ops-tabs" role="group" aria-label="Mail workspace">
        <Button tone="quiet" disabled={phase !== null} aria-pressed={panel === 'edit'} onClick={() => setPanel('edit')}>Provider settings</Button>
        <Button tone="quiet" disabled={phase !== null} aria-pressed={panel === 'checks'} onClick={() => setPanel('checks')}>Delivery checks</Button>
      </div>
      {notice ? <Notice>{notice}</Notice> : null}
      {failure && !pending ? <Notice tone="bad">{failure}</Notice> : null}
      {needsReload ? <div><Button type="button" tone="quiet" disabled={phase !== null} onClick={() => void reload()}>Reload saved settings</Button></div> : null}
      {panel === 'edit' ? <section className="ops-surface" aria-label="Provider settings">
        <p className="tam-muted">Choose how this instance sends account verification, recovery and other transactional email. Selecting a provider doesn’t change the active one until you save.</p>
        {credentialsAvailable ? <p className="tam-muted">Add a required credential in <Link to="/admin/credentials/mail">Service credentials</Link> before switching to a new provider.</p> : null}
        <form className="tam-form" onSubmit={save} autoComplete="off">
          <fieldset disabled={phase !== null || needsReload || !!pending}>
            <legend>Mail provider</legend>
            <div className="ops-tabs tam-options">
              {providers.map(provider => <Button key={provider.mode} type="button" disabled={modeLocked}
                tone="quiet" aria-pressed={provider.mode === chosen}
                onClick={() => { if (provider.mode !== chosen) select(provider.mode); }}>{name(provider)}</Button>)}
            </div>
            {modeLocked ? <p className="tam-muted">The active provider is managed by this deployment.</p> : null}
            {deploymentDetails.some(row => row.writesOnSave === 'deployment environment') ? <Notice>
              Some mail changes save to the deployment environment, rather than only to the database.
            </Notice> : null}
            {selected ? <div className="tam-section">
              <h2 className="ops-section-title">{name(selected)}</h2>
              <p className="tam-muted">{selected.mode === 'disabled' ? 'This instance won’t send email. Existing provider settings are kept.' : selected.summary}</p>
              {standard.length ? <div className="tam-fields">{standard.map(renderField)}</div> : null}
              {advanced.length ? <details key={selected.mode}>
                <summary>{selected.mode === 'api' ? 'Authentication and JSON field mapping' : 'Advanced delivery settings'}</summary>
                <div className="tam-fields">{advanced.map(renderField)}</div>
              </details> : null}
            </div> : <Notice>Provider settings are not available from this server.</Notice>}
            {deploymentDetails.length ? <details>
              <summary>Deployment details</summary>
              <dl className="tam-facts">{deploymentDetails.map(row => <div key={row.key}>
                <dt>{row.label}</dt>
                <dd>{row.env ? <code>{row.env}</code> : 'Instance configuration'}
                  {row.locked ? ' · Host-managed' : row.seededFrom ? ' · Initially set by deployment' : ''}
                  {row.pendingRestart ? ' · Restart pending' : ''}
                </dd>
              </div>)}</dl>
            </details> : null}
            <div className="ops-actions tam-options">
              <span className="tp-meta" role="status">{dirty ? 'Review your edits before applying' : 'No unsaved changes'}</span>
              <Button type="submit" disabled={!dirty || !selected}>{phase === 'save' ? 'Saving…' : 'Save mail settings'}</Button>
              <Button type="button" tone="quiet" disabled={!dirty} onClick={discard}>Discard edits</Button>
            </div>
          </fieldset>
        </form>
      </section> : <section className="ops-surface" aria-label="Delivery checks">
          <div>
            <h2 className="ops-section-title">Checks for the saved provider</h2>
            <p className="ops-section-subtitle">{dirty
              ? 'Save or discard your draft in Provider settings before running checks.'
              : 'Configuration validation and provider contact are separate actions.'}</p>
          </div>
          {!needsReload && mail.current !== 'disabled' && problems.length ? <ul className="tam-problems">
            {problems.map((problem, index) => <li key={index}>{problem}</li>)}
          </ul> : null}
          <p className="tam-muted">{dirty ? 'The saved status does not include your unsaved changes.' : 'Validation checks the saved settings. It does not contact the provider or send mail.'}</p>
          <Button type="button" tone="quiet" disabled={phase !== null || dirty || needsReload || mail.current === 'disabled'}
            onClick={() => void check()}>{phase === 'check' ? 'Checking…' : 'Validate saved configuration'}</Button>
          {mail.current !== 'disabled' && !mail.capabilities?.testExpectedMode
            ? <p className="tam-muted">Update the instance to enable provider test actions here.</p> : null}
          {canTest ? <details className="tam-test" key={mail.current}>
            <summary>{smtpCheck ? 'Check SMTP connection' : 'Send a test email'}</summary>
            {smtpCheck ? <div className="tam-field">
              <p>Checks whether the relay accepts the connection. No email will be sent.</p>
              <Button type="button" tone="quiet" disabled={phase !== null} onClick={() => {
                setTestError(''); setTestResult(''); setTestRecipient('');
              }}>Review connection check</Button>
              {testResult ? <Notice>{testResult}</Notice> : null}
            </div> : <form className="tam-field" onSubmit={event => {
              event.preventDefault();
              if (validRecipient && !busy.current) { setTestError(''); setTestResult(''); setTestRecipient(recipient.trim()); }
            }}>
              <p>This contacts {active ? name(active) : 'the saved provider'}. Use an address you control.</p>
              <label htmlFor="tam-test-recipient">Test recipient</label>
              <input id="tam-test-recipient" type="email" className="ui-input" value={recipient} required maxLength={254}
                disabled={phase !== null} onChange={event => setRecipient(event.target.value)} />
              <Button type="submit" tone="quiet" disabled={!validRecipient || phase !== null}>Review test email</Button>
              {testResult ? <Notice>{testResult}</Notice> : null}
            </form>}
          </details> : null}
      </section>}
    </div>
    {pending ? <Dialog open title="Apply mail configuration?"
      description={chosen === 'disabled' ? 'Turning mail off stops new verification and recovery emails. Saved provider settings are kept.'
        : 'Changes apply to new transactional email. This does not test the provider or send an email.'}
      onClose={() => { if (!busy.current) { setPending(null); setFailure(''); } }} actions={<>
        <Button type="button" tone="quiet" disabled={phase !== null} onClick={() => { setPending(null); setFailure(''); }}>Keep editing</Button>
        <Button type="button" disabled={phase !== null} onClick={() => void apply(pending, true)}>{phase === 'save' ? 'Saving…' : 'Apply changes'}</Button>
      </>}>
      <p>Provider: {selected ? name(selected) : 'Not available'}</p>
      {failure ? <Notice tone="bad">{failure}</Notice> : null}
    </Dialog> : null}
    {testRecipient !== null ? <Dialog open title={smtpCheck ? 'Check the SMTP connection?' : 'Send a real test email?'}
      description={smtpCheck ? 'This contacts the configured SMTP relay but does not send an email.'
        : 'This contacts the active provider and may send a real email to the address below.'}
      onClose={() => { if (!busy.current) { setTestRecipient(null); setTestError(''); } }} actions={<>
        <Button type="button" tone="quiet" disabled={phase !== null} onClick={() => { setTestRecipient(null); setTestError(''); }}>Cancel</Button>
        <Button type="button" disabled={phase !== null || !canTest} onClick={() => void sendTest()}>{phase === 'test' ? smtpCheck ? 'Checking…' : 'Sending…' : smtpCheck ? 'Check connection' : 'Send test email'}</Button>
      </>}>
      {testRecipient ? <p className="tam-recipient">{testRecipient}</p> : null}
      {testError ? <Notice tone="bad">{testError}</Notice> : null}
    </Dialog> : null}
  </>;
}
