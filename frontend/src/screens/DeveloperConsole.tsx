import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { DeveloperApi as Dev, type Bot, type Hook, type ScopeGroup } from '../platform/developerApi';
import { backendUrl } from '../platform/config';
import { ApplicationInstallManagement, CommunityInstalledBots } from '../features/developer/BotInstallManagement';
import { session } from '../platform/session';
import { loadPlaces, places } from '../platform/places';
import { useStore } from '../platform/useStore';
import { Button, Card, Notice, TextField } from '../ui/primitives';
import { Dialog } from '../ui/overlays';
import { LoadState, readable, useRead } from './PageDirectory';
import { Link } from '../ui/Link';
import './developer-console.css';
import './standalone-portal.css';

export type DeveloperSection = 'keys' | 'applications' | 'webhooks';
type Confirmation = {title: string; description: string; label: string; action: () => Promise<void>; danger?: boolean};
type Actions = {run: (work: () => Promise<void>) => Promise<void>; busy: boolean; show: (value: string) => void; ask: (value: Confirmation) => void};

function Grants({groups, selected, change}: {groups: ScopeGroup[]; selected: string[]; change: (selected: string[]) => void}) {
  return <fieldset className="td-grants"><legend>Explicit scopes</legend><p className="tp-description">Grant only the permissions the integration needs.</p>
    {groups.map(group => <details key={group.name}><summary>{group.name}</summary>
      {group.scopes.map(item => <label key={item.name} className="td-scope"><input type="checkbox" checked={selected.includes(item.name)}
        onChange={event => change(event.target.checked ? [...selected, item.name] : selected.filter(scope => scope !== item.name))} />
        <span><code>{item.name}</code><span className="tp-description">{item.description}</span></span></label>)}
    </details>)}
  </fieldset>;
}

function KeyUsage({id}: {id: string}) {
  const result = useRead(signal => Dev.keyUsage(id, signal), [id]);
  return <Card title="Key usage"><LoadState {...result} />{result.data ? <>
    <p className="tp-description">Last {result.data.windowMinutes} minutes</p>
    <dl>{Object.entries(result.data.totals).map(([field, value]) => <div key={field}><dt>{field}</dt><dd>{value}</dd></div>)}</dl>
    {(result.data.byRoute || []).map(row => <p key={row.route}><code>{row.route}</code> · {row.requests}</p>)}
  </> : null}</Card>;
}

function Keys({actions, scopes}: {actions: Actions; scopes: ScopeGroup[] | null}) {
  const result = useRead(Dev.keys, []);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [expiry, setExpiry] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [usage, setUsage] = useState('');
  function create(event: FormEvent) {
    event.preventDefault();
    void actions.run(async () => {
      const created = await Dev.createKey({name: name.trim(), scopes: selected, ...(expiry ? {expiresAt: new Date(expiry).toISOString()} : {})});
      setName(''); setExpiry(''); setSelected([]); setCreating(false); actions.show(created.secret); result.retry();
    });
  }
  return <div className="tp-stack">
    <Card title="Personal API keys" footer={scopes ? <Button tone="quiet" onClick={() => setCreating(!creating)}>{creating ? 'Cancel new key' : 'New API key'}</Button> : null}>
      <LoadState {...result} empty={result.data?.keys.length === 0 ? 'You have no API keys.' : undefined} />
      {result.data?.keys.map(key => <div key={key.id} className="td-row">
        <div><strong>{key.name}</strong><p className="tp-description">{key.status} · {key.rateLimitPerMinute ?? '—'} requests/minute</p>
          <p className="tp-description">{key.scopes.join(', ') || 'No scopes'}{key.expiresAt ? ' · Expires ' + new Date(key.expiresAt).toLocaleString() : ''}</p></div>
        <div className="tp-actions">
          <Button tone="quiet" onClick={() => setUsage(usage === key.id ? '' : key.id)}>{usage === key.id ? 'Hide usage' : 'Usage'}</Button>
          {key.kind !== 'bot' && key.status === 'active' ? <>
            <Button tone="quiet" disabled={actions.busy} onClick={() => actions.ask({title: 'Rotate API key?', description: 'The current secret will stop working immediately.', label: 'Rotate key', action: async () => {actions.show((await Dev.rotateKey(key.id)).secret); result.retry();}})}>Rotate</Button>
            <Button tone="danger" disabled={actions.busy} onClick={() => actions.ask({title: 'Revoke API key?', description: 'Every secret for this key will stop working.', label: 'Revoke key', danger: true, action: async () => {await Dev.revokeKey(key.id); result.retry();}})}>Revoke</Button>
          </> : null}
        </div>
      </div>)}
    </Card>
    {usage ? <KeyUsage key={usage} id={usage} /> : null}
    {creating && scopes ? <Card title="Create an API key"><form className="tp-stack" onSubmit={create}>
      <TextField label="Key name" value={name} onChange={e => setName(e.target.value)} required maxLength={80} />
      <TextField label="Expiry (optional)" type="datetime-local" value={expiry} onChange={e => setExpiry(e.target.value)} />
      <Grants groups={scopes} selected={selected} change={setSelected} />
      <Button type="submit" disabled={actions.busy || !name.trim() || !selected.length}>Create key</Button>
    </form></Card> : null}
  </div>;
}

function Commands({server, bot, actions}: {server: string; bot: Bot; actions: Actions}) {
  const list = useRead(signal => Dev.commands(server, bot.id, signal), [server, bot.id]);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [response, setResponse] = useState('');
  function submit(e: FormEvent) {
    e.preventDefault();
    const action = async () => {
      await Dev.registerCommand(server, bot.id, {name: name.trim(), description, response});
      setName(''); setDescription(''); setResponse(''); list.retry();
    };
    if (list.data?.commands.some(command => command.name === name.trim())) actions.ask({
      title: 'Replace command?', description: 'The saved response for this command will be replaced.', label: 'Replace command', action,
    });
    else void actions.run(action);
  }
  return <Card title={'Commands for ' + bot.name}>
    <LoadState {...list} empty={list.data?.commands.length === 0 ? 'No commands registered.' : undefined} />
    {list.data?.commands.map(command => <div className="td-row" key={command.id}>
      <div><strong>/{command.name}</strong><p className="tp-description">{command.description}</p></div>
      <Button tone="danger" disabled={actions.busy} onClick={() => actions.ask({title: 'Remove command?', description: '/' + command.name + ' will no longer be available.', label: 'Remove command', danger: true, action: async () => {await Dev.removeCommand(server, bot.id, command.id); list.retry();}})}>Remove</Button>
    </div>)}
    {list.data && bot.status === 'active' ? <form className="tp-stack" onSubmit={submit}>
      <TextField label="Command name" value={name} onChange={e => setName(e.target.value)} pattern="[a-z0-9_-]+" required />
      <TextField label="Command description" value={description} onChange={e => setDescription(e.target.value)} />
      <TextField label="Command response" value={response} onChange={e => setResponse(e.target.value)} required />
      <Button type="submit" disabled={actions.busy}>Register command</Button>
    </form> : null}
  </Card>;
}

function Applications({server, actions, scopes, installsEnabled}: {server: string; actions: Actions; scopes: ScopeGroup[] | null; installsEnabled: boolean}) {
  const list = useRead(signal => Dev.apps(server, signal), [server]);
  const [editing, setEditing] = useState<Bot | null | undefined>();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [activeId, setActiveId] = useState('');
  const [tab, setTab] = useState<'general' | 'bot' | 'commands' | 'installation'>('general');
  const viewer = useStore(session).user;
  const owns = (bot: Bot) => !!viewer && viewer.id === bot.ownerUserId;
  const managesLinks = (bot: Bot) => installsEnabled && !bot.installationId && owns(bot);
  function form(bot: Bot | null) {setEditing(bot); setName(bot?.name || ''); setDescription(bot?.description || ''); setSelected([]);}
  function submit(e: FormEvent) {
    e.preventDefault();
    void actions.run(async () => {
      const body = {name: name.trim(), description};
      if (editing) await Dev.renameBot(server, editing.id, body);
      else actions.show((await Dev.createBot(server, {...body, scopes: selected})).token);
      setEditing(undefined); list.retry();
    });
  }
  // Clones are not locally authored applications: list them only in the
  // separate manager surface, with its narrower uninstall permission.
  const sourceBots = list.data?.applications.filter(bot => !bot.installationId);
  const active = sourceBots?.find(bot => bot.id === activeId);
  return <div className="tp-stack">
    {!active ? <Card title="Community applications" footer={list.data && scopes ? <Button tone="quiet" onClick={() => form(null)}>New application</Button> : null}>
      <LoadState {...list} empty={sourceBots?.length === 0 ? 'This community has no applications.' : undefined} />
      {sourceBots?.map(bot => <button type="button" className="td-application-row" key={bot.id}
        aria-label={'Manage ' + bot.name} onClick={() => {setActiveId(bot.id); setEditing(undefined); setTab('general');}}>
        <span><strong>{bot.name}</strong>{bot.description ? <small>{bot.description}</small> : null}</span>
        <span>{bot.status} <span aria-hidden="true">→</span></span>
      </button>)}
    </Card> : <>
      <Button tone="quiet" onClick={() => {setActiveId(''); setEditing(undefined);}}>All applications</Button>
      <header className="td-application-heading">
        <p>Application workspace</p><h2>{active.name}</h2>
      </header>
      <div className="td-application-layout">
        <nav className="td-application-nav" aria-label="Application sections">
          <Button tone="quiet" aria-pressed={tab === 'general'} onClick={() => setTab('general')}>General information</Button>
          <Button tone="quiet" aria-pressed={tab === 'bot'} onClick={() => {setTab('bot'); setEditing(undefined);}}>Bot</Button>
          <Button tone="quiet" aria-pressed={tab === 'commands'} onClick={() => {setTab('commands'); setEditing(undefined);}}>Commands</Button>
          {managesLinks(active) ? <Button tone="quiet" aria-pressed={tab === 'installation'} onClick={() => {setTab('installation'); setEditing(undefined);}}>Installation</Button> : null}
        </nav>
        <div className="tp-stack td-application-content">
        {tab === 'general' ? <Card title="General information">
          <p className="tp-description">{active.description || 'No description'} · {active.status}</p>
          <p className="tp-description">Application ID <code>{active.id}</code></p>
          {active.status === 'active' ? <Button tone="quiet" onClick={() => form(active)}>Edit</Button> : null}
        </Card> : null}
        {tab === 'bot' ? <Card title="Bot credentials">
          <p className="tp-description">Keep the bot token in your server environment. A rotated token is shown only once.</p>
          <p className="tp-description"><strong>Granted scopes</strong> · {active.credential?.scopes.join(', ') || 'No scopes listed'}</p>
          {active.status === 'active' ? <div className="tp-actions">
            <Button tone="quiet" disabled={actions.busy} onClick={() => actions.ask({title: 'Rotate bot token?', description: 'The current token will no longer authenticate.', label: 'Rotate token', action: async () => {actions.show((await Dev.rotateBot(server, active.id)).token); list.retry();}})}>Rotate token</Button>
            <Button tone="danger" disabled={actions.busy} onClick={() => actions.ask({title: 'Revoke bot?', description: 'The application credential will stop working.', label: 'Revoke application', danger: true, action: async () => {await Dev.revokeBot(server, active.id); list.retry();}})}>Revoke</Button>
          </div> : null}
        </Card> : null}
        {tab === 'commands' ? <Commands key={active.id} server={server} bot={active} actions={actions} /> : null}
        {tab === 'installation' && managesLinks(active) ? <ApplicationInstallManagement key={active.id} appId={active.id}
          appName={active.name} active={active.status === 'active'} actions={actions} /> : null}
        </div>
      </div>
    </>}
    {editing !== undefined ? <Card title={editing ? 'Edit application' : 'Create application'}>
      <form className="tp-stack" onSubmit={submit}>
        <TextField label="Application name" value={name} onChange={e => setName(e.target.value)} required />
        <TextField label="Application description" value={description} onChange={e => setDescription(e.target.value)} />
        {!editing && scopes ? <Grants groups={scopes} selected={selected} change={setSelected} /> : null}
        <div className="tp-actions"><Button type="submit" disabled={actions.busy || !name.trim() || (!editing && !selected.length)}>{editing ? 'Save app' : 'Create app'}</Button>
          <Button tone="quiet" onClick={() => setEditing(undefined)}>Cancel</Button></div>
      </form>
    </Card> : null}
  </div>;
}

function DeliveryLog({server, hook}: {server: string; hook: string}) {
  const rows = useRead(signal => Dev.deliveries(server, hook, signal), [server, hook]);
  return <Card title="Webhook deliveries"><LoadState {...rows} empty={rows.data?.deliveries.length === 0 ? 'No deliveries recorded.' : undefined} />
    {rows.data?.deliveries.map(row => <div className="td-row" key={row.id}><strong>{row.eventType ? row.eventType + ' · ' : ''}{row.status}</strong><span>{row.statusCode ?? 'No HTTP status'}</span><span>{row.createdAt ? new Date(row.createdAt).toLocaleString() : ''}</span></div>)}
  </Card>;
}

function WebhookRegistration({server, hook, actions, done}: {server: string; hook: Hook | null; actions: Actions; done: () => void}) {
  const types = useRead(Dev.eventTypes, []);
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [events, setEvents] = useState<string[]>([]);
  const [problem, setProblem] = useState<string | null>(null);
  function submit(e: FormEvent) {
    e.preventDefault();
    setProblem(null);
    if (!events.length || (!hook && !name.trim())) return;
    if (!hook) {
      try {
        const target = new URL(url.trim());
        if (target.protocol !== 'https:' || target.username || target.password) throw new Error();
      } catch {setProblem('Enter an HTTPS endpoint without embedded login credentials.'); return;}
    }
    actions.ask({title: hook ? 'Subscribe this webhook?' : 'Register outgoing webhook?',
      description: 'The instance will send the selected community events to the receiving service. Only continue if that service is authorised to receive the data.',
      label: hook ? 'Subscribe' : 'Register webhook',
      action: async () => {
        if (hook) await Dev.subscribe(server, hook.id, events);
        else {
          const created = await Dev.createHook(server, {name: name.trim(), url: url.trim(), events});
          actions.show(created.secret || created.webhook.secret || '');
        }
        done();
      }});
  }
  return <Card title={hook ? 'New subscription for ' + hook.name : 'New outgoing webhook'}><form className="tp-stack" onSubmit={submit}>
    {hook ? null : <>
      <TextField label="Webhook name" value={name} onChange={e => setName(e.target.value)} maxLength={64} required />
      <TextField label="HTTPS endpoint" value={url} onChange={e => setUrl(e.target.value)} type="url" pattern="https://.+" required />
    </>}
    {problem ? <Notice tone="bad">{problem}</Notice> : null}
    <LoadState {...types} />
    {types.data ? <fieldset className="td-grants"><legend>Deliver these events</legend>
      {types.data.types.map(type => <label className="td-scope" key={type}>
        <input type="checkbox" checked={events.includes(type)} onChange={e => setEvents(e.target.checked ? [...events, type] : events.filter(event => event !== type))}/>
        <code>{type}</code>
      </label>)}
    </fieldset> : null}
    <div className="tp-actions"><Button type="submit" disabled={actions.busy || !events.length || (!hook && (!name.trim() || !url.trim()))}>Review delivery</Button>
      <Button tone="quiet" onClick={done}>Cancel</Button></div>
  </form></Card>;
}

function Webhooks({server, actions}: {server: string; actions: Actions}) {
  const list = useRead(signal => Dev.hooks(server, signal), [server]);
  const subscriptions = useRead(signal => Dev.subscriptions(server, signal), [server]);
  const [detail, setDetail] = useState('');
  const [registration, setRegistration] = useState<Hook | null | undefined>();
  function done() {setRegistration(undefined); list.retry(); subscriptions.retry();}
  return <div className="tp-stack"><Card title="Community webhooks" footer={list.data ? <Button tone="quiet" onClick={() => setRegistration(null)}>New webhook</Button> : null}>
    <LoadState {...list} empty={list.data?.webhooks.length === 0 ? 'This community has no webhooks.' : undefined} />
    {subscriptions.error && list.data ? <LoadState {...subscriptions} /> : null}
    {list.data?.webhooks.map(hook => <div className="td-row" key={hook.id}><div>
      <strong>{hook.name}</strong><p className="tp-description">{hook.active ? 'Active' : 'Inactive'}</p>
      {subscriptions.data?.subscriptions.filter(item => item.webhookId === hook.id).map(item => <div className="td-row" key={item.id}>
        <code>{item.events.join(', ')}</code>
        <Button tone="quiet" disabled={actions.busy} onClick={() => actions.ask({title: 'End subscription?', description: 'This endpoint will stop receiving events for this subscription.', label: 'End subscription', danger: true, action: async () => {await Dev.unsubscribe(server, item.id); subscriptions.retry();}})}>Unsubscribe</Button>
      </div>)}
    </div><div className="tp-actions">
        <Button tone="quiet" onClick={() => setDetail(detail === hook.id ? '' : hook.id)}>{detail === hook.id ? 'Hide deliveries' : 'Deliveries'}</Button>
        <Button tone="quiet" disabled={actions.busy} onClick={() => setRegistration(hook)}>Add subscription</Button>
        <Button tone="quiet" disabled={actions.busy} onClick={() => actions.ask({title: 'Rotate signing secret?', description: 'Update the receiving service before trusting future signatures.', label: 'Rotate secret', action: async () => {actions.show((await Dev.rotateHook(server, hook.id)).secret);}})}>Rotate secret</Button>
        <Button tone="danger" disabled={actions.busy} onClick={() => actions.ask({title: 'Remove webhook?', description: 'Future deliveries to this endpoint will stop.', label: 'Remove webhook', danger: true, action: async () => {await Dev.removeHook(server, hook.id); if (detail === hook.id) setDetail(''); list.retry(); subscriptions.retry();}})}>Remove</Button>
    </div></div>)}
  </Card>{registration !== undefined ? <WebhookRegistration key={registration?.id || 'new'} server={server} hook={registration} actions={actions} done={done} /> : null}
  {detail ? <DeliveryLog key={detail} server={server} hook={detail} /> : null}</div>;
}

export function DeveloperConsole({section = 'keys'}: {section?: DeveloperSection}) {
  const placeState = useStore(places);
  const {servers} = placeState;
  const viewer = useStore(session).user;
  useEffect(() => { if (section !== 'keys') void loadPlaces(); }, [section]);
  const [server, setServer] = useState('');
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const [secret, setSecret] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const scopes = useRead(Dev.scopes, []);
  const instance = useRead(Dev.instance, []);
  const ready = servers.find(entry => entry.id === server);
  const installsEnabled = instance.data?.features?.botInstallLinks === true;
  const canManageTarget = ready && (ready.is_owner || ready.permissions?.some(permission => permission === '*' || permission === 'MANAGE_SERVER'));
  async function run(work: () => Promise<void>) {
    if (busy) return;
    setError(null); setBusy(true);
    try {await work();}
    catch (failure) {setError(readable(failure));}
    finally {setBusy(false);}
  }
  const actions: Actions = {run, busy, show: value => {if (value) {setCopied(null); setSecret(value);}}, ask: setConfirmation};
  let body: ReactNode;
  if (section === 'keys') body = <Keys actions={actions} scopes={scopes.data?.groups || null} />;
  else body = <>
    <Card title="Community to manage">
      <label className="tp-field">Community<select className="ui-input" aria-label="Community" value={server} onChange={e => {setError(null); setServer(e.target.value);}} disabled={busy}>
        <option value="">Select a community</option>{servers.map(item => <option value={item.id} key={item.id}>{item.name}</option>)}
      </select></label>
      <LoadState waiting={placeState.status === 'loading' && 'Loading communities…'} error={placeState.error} retry={() => void loadPlaces(true)} />
    </Card>
    {ready ? (section === 'applications' ? <>
      <Applications key={'applications:' + server} server={server} actions={actions} scopes={scopes.data?.groups || null} installsEnabled={installsEnabled} />
      {installsEnabled && canManageTarget ? <CommunityInstalledBots key={'installed:' + server} serverId={server} actions={actions} /> : null}
    </> : <Webhooks key={server} server={server} actions={actions} />) : null}
  </>;
  return <div className="td-portal">
    <header className="td-portal-header">
      <Link to="/portal/applications" className="td-portal-brand">Trycord <span>App Portal</span></Link>
      <div>{viewer ? <span>{viewer.displayName || viewer.username}</span> : null}
        <a href="/developers/docs/">Docs</a><Link to="/">Open Trycord</Link>
      </div>
    </header>
    <div className="td-portal-layout">
    <nav className="td-portal-nav" aria-label="Developer sections">
      {([['applications','Applications'], ['keys','API keys'], ['webhooks','Webhooks']] as const).map(([id,label]) =>
        <Link key={id} to={'/portal/' + id} aria-current={section === id ? 'page' : undefined}>{label}</Link>)}
    </nav>
    <main className="td-portal-main"><h1>{section === 'applications' ? 'Applications' : section === 'keys' ? 'API keys' : 'Webhooks'}</h1>
    {section === 'applications' ? <p className="tp-description">Register apps, manage credentials, scopes, installs and commands here. Run your bot code on your own host.</p> : null}
    <Card title="API contract">
      <LoadState {...instance} />
      {instance.data ? <p>{instance.data.name} · API {instance.data.apiVersion} · Event envelope {instance.data.eventVersion}</p> : null}
      <a rel="noopener noreferrer" target="_blank" href={backendUrl() + '/api/v1/openapi.json'}>OpenAPI document</a>
    </Card>
    {section === 'applications' && instance.data && !installsEnabled
      ? <Notice>This instance does not currently offer bot install links. You can still manage its local applications.</Notice> : null}
    {section !== 'webhooks' && scopes.error ? <LoadState {...scopes} /> : null}
    {error ? <Notice tone="bad">{error}</Notice> : null}
    {body}
    <Dialog open={!!confirmation} title={confirmation?.title || 'Confirm'} description={confirmation?.description}
      onClose={() => setConfirmation(null)} actions={<><Button tone="quiet" onClick={() => setConfirmation(null)}>Cancel</Button>
        <Button tone={confirmation?.danger ? 'danger' : 'primary'} onClick={() => {const work = confirmation?.action; setConfirmation(null); if (work) void run(work);}}>{confirmation?.label}</Button></>} />
    <Dialog open={secret !== null} title="One-time credential" description="Copy this value now. It cannot be retrieved after closing." onClose={() => setSecret(null)}
      actions={<Button onClick={() => setSecret(null)}>Done</Button>}>
      <p className="td-secret"><code>{secret}</code></p>
      <Button tone="quiet" onClick={() => {if (!navigator.clipboard) {setCopied('Select and copy the value manually.'); return;} void navigator.clipboard.writeText(secret || '').then(() => setCopied('Copied.'), () => setCopied('Copy failed. Select and copy the value manually.'));}}>Copy credential</Button>
      {copied ? <p role="status">{copied}</p> : null}
    </Dialog>
    </main>
    </div>
  </div>;
}
