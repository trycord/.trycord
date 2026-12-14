import { SettingsPage } from '../features/settings/SettingsSurface';
import { useState } from 'react';
import { ExtensionsApi as Api, type Capability, type InstalledEntry, type Policy, type RegistryEntry, type Workflow } from '../platform/extensionsApi';
import { session } from '../platform/session';
import { useStore } from '../platform/useStore';
import { Button, Card, Notice } from '../ui/primitives';
import { Dialog } from '../ui/overlays';
import { LoadState, readable, useRead } from './PageDirectory';

type Confirm = { title: string; description: string; label: string; action: () => Promise<void>; danger?: boolean };
type Action = { error: string; clear: () => void; ask: (pending: Confirm) => void; busy: boolean; execute: (work: () => Promise<void>) => Promise<void>; report: (message: string) => void };
type Pane = 'registry' | 'installed' | 'policy' | 'workflows';

function choices(value: string) { return [...new Set(value.split(/\r?\n/).map(entry => entry.trim()).filter(Boolean))]; }

export function jsonObject(value: string): Record<string, unknown> {
  const result: unknown = JSON.parse(value);
  if (!result || typeof result !== 'object' || Array.isArray(result)) throw new Error('Enter a JSON object.');
  return result as Record<string, unknown>;
}

function CapabilityText({ id, catalogue }: { id: string; catalogue: Capability[] }) {
  const capability = catalogue.find(row => row.id === id);
  return <span><strong>{capability?.label || id}</strong> <code>{id}</code>
    {capability?.description ? <span className="tb-list-sub">{capability.description}{capability.risk ? ' · ' + capability.risk : ''}</span> : null}
  </span>;
}

function Registry({ admin, catalogue, actions }: { admin: boolean; catalogue: Capability[]; actions: Action }) {
  const [refresh, setRefresh] = useState(0);
  const registry = useRead(signal => Api.registry(refresh > 0, signal), [refresh]);
  const [entry, setEntry] = useState<RegistryEntry | null>(null);
  const [selected, setSelected] = useState<string[]>([]);

  return <>
    <Card title="Extension registry">
      <div className="tb-stack">
        <LoadState {...registry} />
        {registry.data ? <div className="tb-stack">
          <p className="tb-muted">Source: {registry.data.registry.source}. {registry.data.registry.stale ? 'Showing a cached registry.' : ''}</p>
          {!registry.data.registry.available ? <Notice tone="bad">{registry.data.registry.error || 'The registry is unavailable.'}</Notice> : null}
          {registry.data.registry.extensions.length ? <ul className="tb-list">
            {registry.data.registry.extensions.map(row => <li className="tb-list-row tb-group-member-row" key={row.id}>
              <span className="tb-list-main"><span className="tb-list-title">{row.name} <small>{row.version}</small></span>
                <span className="tb-list-sub">{row.description || row.id}</span></span>
              <Button tone="quiet" aria-label={'Review ' + row.name} disabled={actions.busy}
                onClick={() => void actions.execute(async () => { setSelected([]); setEntry((await Api.package(row.id)).package); })}>Review</Button>
            </li>)}
          </ul> : <p className="tb-muted">No packages are available from this registry.</p>}
        </div> : null}
        <Button tone="quiet" disabled={registry.waiting} onClick={() => setRefresh(value => value + 1)}>Refresh registry</Button>
      </div>
    </Card>
    {entry ? <Dialog open wide title={entry.name + ' · ' + entry.version}
      onClose={() => { if (!actions.busy) { setEntry(null); actions.clear(); } }}
      actions={admin && entry.installable ? <Button disabled={actions.busy} onClick={() => void actions.execute(async () => {
        const answer = await Api.install(entry, selected);
        setEntry(null);
        actions.report('Extension installed.' + (answer.refused?.length ? ' Refused grants: ' + answer.refused.map(row => row.capability).join(', ') : ''));
      })}>Install with selected permissions</Button> : undefined}>
      <div className="tb-stack">
        {actions.error ? <Notice tone="bad">{actions.error}</Notice> : null}
        <p>{entry.description || entry.id}</p>
        <p className="tb-muted">Publisher: {entry.author || 'Not specified'} · Review: {entry.reviewStatus || 'Not specified'} · Signature: {entry.signature?.status || 'Not reported'}</p>
        {entry.trusted ? <Notice tone="bad">Trusted packages run code inside the server process. Only install code you trust with this instance.</Notice> : null}
        {!entry.installable ? <Notice tone="bad">{entry.reason || 'The instance policy does not allow installation.'}</Notice> : null}
        <fieldset className="tb-stack"><legend>Requested permissions</legend>
          {(entry.requestedCapabilities || []).map(id => <label key={id} className="tb-inline">
            {admin && entry.installable ? <input type="checkbox" checked={selected.includes(id)}
              disabled={actions.busy || !catalogue.some(cap => cap.id === id)}
              onChange={event => setSelected(value => event.target.checked ? [...value, id] : value.filter(key => key !== id))} /> : null}
            <CapabilityText id={id} catalogue={catalogue} />
          </label>)}
          {!entry.requestedCapabilities?.length ? <p className="tb-muted">This package requests no permissions.</p> : null}
        </fieldset>
        {admin && entry.installable ? <p className="tb-muted">Only checked permissions will be granted.</p> : null}
      </div>
    </Dialog> : null}
  </>;
}

function Installed({ catalogue, actions }: { catalogue: Capability[]; actions: Action }) {
  const list = useRead(Api.installed, []);
  const [rollback, setRollback] = useState<{ row: InstalledEntry; versions: string[]; picked: string } | null>(null);
  function mutate(work: () => Promise<unknown>, message: string) {
    return actions.execute(async () => { await work(); actions.report(message); list.retry(); });
  }
  return <>
    <LoadState {...list} empty={list.data?.extensions.length === 0 ? 'No extensions installed.' : undefined} />
    {list.data?.extensions.map(row => {
      const live = row.state !== 'removed';
      const enabled = row.state === 'enabled';
      const grants = row.grants || [];
      return <Card key={row.id} title={row.name || row.id}>
        <div className="tb-stack">
          <p>{row.description || row.id}</p><p className="tb-muted">Version {row.version} · {row.state} · Signature: {row.signature?.status || 'Not reported'}</p>
          {row.lastError ? <Notice tone="bad">{row.lastError}</Notice> : null}
          {row.trusted ? <Notice tone="bad">Trusted code runs in the server process.</Notice> : null}
          {live ? <>
            <div className="tb-form-actions">
              {enabled ? <Button tone="quiet" disabled={actions.busy}
                onClick={() => void mutate(() => Api.enable(row.id, false), 'Extension disabled.')}>Disable</Button>
                : <Button tone="quiet" disabled={actions.busy} onClick={() => actions.ask({
                  title: 'Enable ' + row.name + '?', description: row.trusted
                    ? 'This enables trusted code that runs inside the server process.'
                    : 'It may run workflows using its current grants.',
                  label: 'Enable', action: async () => { await Api.enable(row.id, true); list.retry(); },
                })}>Enable</Button>}
              <Button tone="quiet" disabled={actions.busy} onClick={() => actions.ask({
                title: 'Update ' + row.name + '?', description: 'This will install the version offered by the configured registry. The server applies the current package policy.',
                label: 'Update', action: async () => { await Api.update(row.id); list.retry(); },
              })}>Update</Button>
              <Button tone="quiet" disabled={actions.busy} onClick={() => void actions.execute(async () => {
                const detail = (await Api.detail(row.id)).extension;
                const versions = [...new Set((detail.versions || []).map(version => version.version).filter(value => value !== row.version))];
                if (!versions.length) { actions.report('No earlier versions are available.'); return; }
                setRollback({ row, versions, picked: versions[0] || '' });
              })}>Earlier versions</Button>
              <Button tone="danger" disabled={actions.busy} onClick={() => actions.ask({
                title: 'Remove ' + row.name + '?', description: 'Grants will be revoked and related workflows paused. The history is kept.',
                label: 'Remove extension', danger: true, action: async () => { await Api.remove(row.id); list.retry(); },
              })}>Remove</Button>
            </div>
            <fieldset className="tb-stack"><legend>Requested permissions</legend>
              {(row.requestedCapabilities || []).map(id => <div key={id} className="tb-list-row tb-group-member-row">
                <CapabilityText id={id} catalogue={catalogue} />
                {grants.includes(id) ? <Button tone="quiet" disabled={actions.busy} aria-label={'Revoke ' + id}
                  onClick={() => void mutate(() => Api.revoke(row.id, id), 'Permission revoked.')}>Revoke</Button>
                  : catalogue.some(cap => cap.id === id) ? <Button tone="quiet" disabled={actions.busy} aria-label={'Grant ' + id}
                    onClick={() => actions.ask({
                      title: 'Grant permission to ' + row.name + '?', description: catalogue.find(cap => cap.id === id)?.description || id,
                      label: 'Grant permission', action: async () => { await Api.grant(row.id, id); list.retry(); },
                    })}>Grant</Button> : null}
              </div>)}
              {!row.requestedCapabilities?.length ? <p className="tb-muted">This extension requests no permissions.</p> : null}
            </fieldset>
          </> : null}
        </div>
      </Card>;
    })}
    {rollback ? <Dialog open title={'Roll back ' + rollback.row.name} onClose={() => { if (!actions.busy) { setRollback(null); actions.clear(); } }}
      description="The selected package version will replace the active version.">
      <div className="tb-stack">
        {actions.error ? <Notice tone="bad">{actions.error}</Notice> : null}
        <label className="ui-field">Version<select className="ui-input" value={rollback.picked}
          onChange={event => setRollback({ ...rollback, picked: event.currentTarget.value })}>
          {rollback.versions.map(row => <option key={row}>{row}</option>)}
        </select></label>
        <Button disabled={actions.busy || !rollback.picked}
          onClick={() => void mutate(async () => { await Api.rollback(rollback.row.id, rollback.picked); setRollback(null); }, 'Extension rolled back.')}>Roll back</Button>
      </div>
    </Dialog> : null}
  </>;
}

function PolicyEditor({ current, update, actions }: { current: Policy; update: (policy: Policy) => void; actions: Action }) {
  const [draft, setDraft] = useState(current);
  const [allowlist, setAllowlist] = useState((current.allowlist || []).join('\n'));
  const [signingKeys, setSigningKeys] = useState(JSON.stringify(current.signingKeys || {}, null, 2));
  function submit() {
    void actions.execute(async () => {
      const keys = jsonObject(signingKeys);
      if (Object.values(keys).some(value => typeof value !== 'string')) throw new Error('Every signing key must be a string.');
      const body = { ...draft, allowlist: choices(allowlist), signingKeys: keys as Record<string, string> };
      const save = async () => { update((await Api.savePolicy(body)).policy); actions.report('Extension policy saved.'); };
      const changingMirror = body.registryMode === 'mirror' && (current.registryMode !== 'mirror' || current.registryUrl !== body.registryUrl);
      if (body.allowTrusted && !current.allowTrusted) actions.ask({
        title: 'Allow trusted extension code?', description: 'Trusted package code runs inside the server process. It may read or write anything that process can access.'
          + (changingMirror ? ' This also switches the instance to the mirror entered above.' : ''),
        label: 'Allow trusted code', danger: true, action: save,
      });
      else if (changingMirror) actions.ask({
        title: 'Use this registry mirror?', description: 'The instance will request packages from this mirror. Only use a source you control or trust.',
        label: 'Save mirror policy', action: save,
      });
      else await save();
    });
  }

  return <Card title="Extension policy">
    <form className="tb-stack" onSubmit={event => { event.preventDefault(); submit(); }}>
      <label className="ui-field">Registry source<select className="ui-input" value={draft.registryMode}
        onChange={event => setDraft({ ...draft, registryMode: event.currentTarget.value as Policy['registryMode'] })}>
        <option value="disabled">Disabled</option><option value="builtin">Built-in registry</option><option value="mirror">Custom mirror</option>
      </select></label>
      {draft.registryMode === 'mirror' ? <label className="ui-field">Registry address
        <input className="ui-input" value={draft.registryUrl || ''} maxLength={512} required
          onChange={event => setDraft({ ...draft, registryUrl: event.currentTarget.value })} /></label> : null}
      <label className="ui-field">Allowed package IDs (one per line)
        <textarea className="ui-input" rows={4} value={allowlist} onChange={event => setAllowlist(event.currentTarget.value)} />
      </label>
      <label className="ui-field">Signing keys (JSON object)
        <textarea className="ui-input" rows={4} value={signingKeys} onChange={event => setSigningKeys(event.currentTarget.value)} />
      </label>
      {([['requireSignature', 'Require signatures'], ['allowUnreviewed', 'Allow unreviewed packages'], ['allowTrusted', 'Allow trusted server code']] as const).map(([field, label]) =>
        <label className="tb-inline" key={field}><input type="checkbox" role="switch" className="ui-switch-input" checked={!!draft[field]}
          onChange={event => setDraft({ ...draft, [field]: event.currentTarget.checked })} />{label}</label>)}
      <Button type="submit" disabled={actions.busy}>Save policy</Button>
    </form>
  </Card>;
}

function PolicyPane({ actions }: { actions: Action }) {
  const policy = useRead(Api.policy, []);
  const [saved, setSaved] = useState<Policy | null>(null);
  const current = saved || policy.data?.policy;
  return <><LoadState {...policy} />{current ? <PolicyEditor key={JSON.stringify(current)} current={current} update={setSaved} actions={actions} /> : null}</>;
}

function workflowDraft(row?: Workflow, admin = false) {
  return JSON.stringify(row ? {
    name: row.name, description: row.description, trigger: row.trigger, conditions: row.conditions,
    steps: row.steps, grants: admin ? row.grants : undefined, limits: row.limits, onError: row.onError,
  } : {
    name: 'Log a test entry', trigger: { type: 'manual' },
    steps: [{ type: 'action', action: 'log', params: { message: 'Test run' } }],
    grants: [],
  }, null, 2);
}

function Workflows({ admin, viewerId, actions }: { admin: boolean; viewerId?: string; actions: Action }) {
  const list = useRead(Api.workflows, []);
  const [picked, setPicked] = useState<Workflow | null>(null);
  const [editing, setEditing] = useState<{ id?: string; draft: string } | null>(null);
  const allowed = (row: Workflow) => admin || (row.ownerId != null && row.ownerId === viewerId);
  return <>
    <Card title="Workflows on this instance">
      <div className="tb-stack">
        <LoadState {...list} empty={list.data?.workflows.length === 0 ? 'No workflows to show.' : undefined} />
        {list.data?.workflows.length ? <ul className="tb-list">
          {list.data.workflows.map(row => <li key={row.id} className="tb-list-row tb-group-member-row">
            <span className="tb-list-main"><span className="tb-list-title">{row.name}</span>
              <span className="tb-list-sub">{row.state || 'Unknown state'} · {row.source || 'Workflow'}</span>
              {row.description ? <span className="tb-list-sub">{row.description}</span> : null}
            </span>
            <div className="tb-form-actions">
              {allowed(row) ? <>
                <Button tone="quiet" disabled={actions.busy} aria-label={'Runs for ' + row.name} onClick={() => setPicked(row)}>Runs</Button>
                {row.source !== 'extension' ? <Button tone="quiet" disabled={actions.busy} aria-label={'Edit ' + row.name}
                  onClick={() => setEditing({ id: row.id, draft: workflowDraft(row, admin) })}>Edit</Button> : null}
                <Button tone="quiet" disabled={actions.busy}
                  onClick={() => actions.ask({
                    title: (row.state === 'paused' ? 'Resume ' : 'Pause ') + row.name + '?',
                    description: row.state === 'paused' ? 'Configured triggers may run again.' : 'The workflow will not start new runs while paused.',
                    label: row.state === 'paused' ? 'Resume' : 'Pause',
                    action: async () => { await Api.pause(row.id, row.state !== 'paused'); list.retry(); },
                  })}>{row.state === 'paused' ? 'Resume' : 'Pause'}</Button>
              </> : null}
            </div>
          </li>)}
        </ul> : null}
        <Button tone="quiet" disabled={actions.busy} onClick={() => setEditing({ draft: workflowDraft() })}>New workflow</Button>
      </div>
    </Card>
    {editing ? <Card title={editing.id ? 'Edit workflow definition' : 'New workflow definition'}>
      <div className="tb-stack">
        <p className="tb-muted">The instance validates this JSON definition. Saved rules may run on their configured triggers. Leaving grants out of a member edit keeps the existing permissions.</p>
        <label className="ui-field">Workflow JSON
          <textarea className="ui-input" rows={10} value={editing.draft} maxLength={32768}
            onChange={event => setEditing({ ...editing, draft: event.currentTarget.value })} />
        </label>
        <div className="tb-form-actions">
          <Button tone="quiet" disabled={actions.busy} onClick={() => setEditing(null)}>Cancel</Button>
          <Button disabled={actions.busy || !editing.draft.trim()} onClick={() => void actions.execute(async () => {
            const definition = jsonObject(editing.draft);
            actions.ask({
              title: 'Save this workflow?', description: 'It will be stored on the instance with the triggers and permissions in the definition.',
              label: 'Save workflow', action: async () => {
                const result = await Api.saveWorkflow(definition, editing.id);
                setEditing(null);
                list.retry();
                actions.report(result.grants?.refused?.length
                  ? 'Workflow saved. Refused grants: ' + result.grants.refused.map(row => row.capability).join(', ')
                  : 'Workflow saved.');
              },
            });
          })}>Save definition</Button>
        </div>
      </div>
    </Card> : null}
    {picked ? <WorkflowRuns key={picked.id} workflow={list.data?.workflows.find(row => row.id === picked.id) || picked} actions={actions} onClose={() => setPicked(null)} /> : null}
  </>;
}

function WorkflowRuns({ workflow, actions, onClose }: { workflow: Workflow; actions: Action; onClose: () => void }) {
  const history = useRead(signal => Api.runs(workflow.id, signal), [workflow.id]);
  const [payload, setPayload] = useState('{}');
  const [plan, setPlan] = useState<Awaited<ReturnType<typeof Api.execute>> | null>(null);
  const [detail, setDetail] = useState<Awaited<ReturnType<typeof Api.runDetail>> | null>(null);
  async function run(dry: boolean) {
    await actions.execute(async () => {
      const input = jsonObject(payload);
      const send = async () => {
        const result = await Api.execute(workflow.id, dry, input, globalThis.crypto?.randomUUID?.());
        setPlan(result);
        setDetail(null);
        history.retry();
      };
      if (dry) await send();
      else actions.ask({
        title: 'Run ' + workflow.name + ' now?', description: 'A live run can carry out the actions in this workflow.',
        label: 'Run workflow', action: send,
      });
    });
  }
  return <Card title={'Runs for ' + workflow.name}>
    <div className="tb-stack">
      <label className="ui-field">Run payload (JSON object)
        <textarea className="ui-input" rows={3} value={payload} maxLength={32768} onChange={event => setPayload(event.currentTarget.value)} />
      </label>
      <div className="tb-form-actions">
        <Button tone="quiet" disabled={actions.busy} onClick={() => void run(true)}>Dry run</Button>
        {workflow.state !== 'paused' ? <Button tone="quiet" disabled={actions.busy} onClick={() => void run(false)}>Run now</Button> : null}
        <Button tone="quiet" onClick={history.retry}>Refresh history</Button>
        <Button tone="quiet" onClick={onClose}>Close runs</Button>
      </div>
      {plan ? <div role="status">
        <p>{plan.run.status}{plan.run.reason ? ': ' + plan.run.reason : ''}</p>
        {plan.plan?.length ? <ul>{plan.plan.map(step => <li key={step.index}>
          {step.description || step.action || step.type} · {step.status}{step.note ? ': ' + step.note : ''}
        </li>)}</ul> : null}
      </div> : null}
      <LoadState {...history} empty={history.data?.runs.length === 0 ? 'No runs yet.' : undefined} />
      {history.data?.runs.length ? <ul className="tb-list">
        {history.data.runs.map(row => <li key={row.id} className="tb-list-row">
          <span>{row.status}{row.dryRun ? ' · Dry run' : ''}</span>
          <Button tone="quiet" disabled={actions.busy}
            onClick={() => void actions.execute(async () => setDetail(await Api.runDetail(row.id)))}>View run</Button>
        </li>)}
      </ul> : null}
      {detail ? <div className="tb-stack">
        <p role="status">Selected run: {detail.run.status}</p>
        {detail.steps?.length ? <ul>{detail.steps.map(step => <li key={step.index}>{step.action || step.type} · {step.status}</li>)}</ul> : null}
        {detail.run.status === 'awaiting_approval' ? <div className="tb-form-actions">
          {([true, false] as const).map(approved => <Button key={String(approved)} tone={approved ? 'quiet' : 'danger'}
            disabled={actions.busy} onClick={() => actions.ask({
              title: approved ? 'Approve this run?' : 'Decline this run?',
              description: approved ? 'The workflow can continue to its next step.' : 'The workflow will not proceed on this approval.',
              label: approved ? 'Approve run' : 'Decline run', danger: !approved, action: async () => {
                await Api.approve(detail.run.id, approved);
                setDetail(await Api.runDetail(detail.run.id));
                history.retry();
              },
            })}>{approved ? 'Approve' : 'Decline'}</Button>)}
        </div> : null}
      </div> : null}
    </div>
  </Card>;
}

export function ExtensionsConsole() {
  const viewer = useStore(session).user;
  const admin = viewer?.isAdmin === true;
  const [pane, setPane] = useState<Pane>(() => {
    const value = new URLSearchParams(location.search).get('section');
    return value === 'workflows' || value === 'installed' || value === 'policy' ? value : 'registry';
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [confirmation, ask] = useState<Confirm | null>(null);
  const catalogue = useRead(Api.capabilities, []);
  const offered: Pane[] = admin ? ['registry', 'installed', 'policy', 'workflows'] : ['registry', 'workflows'];
  const selected = offered.includes(pane) ? pane : 'registry';
  async function execute(work: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError('');
    setStatus('');
    try { await work(); }
    catch (failure) { setError(readable(failure)); }
    finally { setBusy(false); }
  }
  const actions: Action = { ask, busy, execute, report: setStatus, error, clear: () => setError('') };
  return <SettingsPage title="Extensions" summary="Review packages and their permissions, or check workflows on this instance.">
    {error && !confirmation ? <Notice tone="bad">{error}</Notice> : null}
    {status ? <p role="status" className="tb-muted">{status}</p> : null}
    <div className="tb-form-actions" role="group" aria-label="Extension console sections">
      {offered.map(section => <Button key={section} tone={selected === section ? 'primary' : 'quiet'}
        aria-pressed={selected === section} disabled={busy} onClick={() => {
          setPane(section); setError(''); setStatus('');
        }}>{section.charAt(0).toUpperCase() + section.slice(1)}</Button>)}
    </div>
    {catalogue.error ? <LoadState {...catalogue} /> : null}
    {selected === 'registry' ? <Registry admin={admin} catalogue={catalogue.data?.capabilities || []} actions={actions} /> : null}
    {selected === 'installed' ? <Installed catalogue={catalogue.data?.capabilities || []} actions={actions} /> : null}
    {selected === 'policy' ? <PolicyPane actions={actions} /> : null}
    {selected === 'workflows' ? <Workflows admin={admin} viewerId={viewer?.id} actions={actions} /> : null}
    {confirmation ? <Dialog open title={confirmation.title} description={confirmation.description}
      onClose={() => { if (!busy) { ask(null); setError(''); } }} actions={<>
        <Button tone="quiet" disabled={busy} onClick={() => { ask(null); setError(''); }}>Cancel</Button>
        <Button tone={confirmation.danger ? 'danger' : 'primary'} disabled={busy} onClick={() => void execute(async () => {
          await confirmation.action();
          ask(null);
          setStatus(value => value || 'Done.');
        })}>{confirmation.label}</Button>
      </>}>
      {error ? <Notice tone="bad">{error}</Notice> : null}
    </Dialog> : null}
  </SettingsPage>;
}
