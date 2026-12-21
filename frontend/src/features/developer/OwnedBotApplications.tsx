import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { DateLabel, LoadState, useRead } from '../../ui/resource';
import { Button, Card, TextField } from '../../ui/primitives';
import { Dialog } from '../../ui/overlays';
import { Icon } from '../../ui/Icon';
import { OwnedBotApplicationsApi as Apps } from '../../platform/ownedBotApplications';
import { botInstallPath } from '../../platform/botInstallLinks';
import { routeHref } from '../../platform/router';
import { PortalAppMark } from './PortalApplicationDirectory';
import type { BotInstallActions } from './BotInstallManagement';

function readAppId() {
  const id = typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('ownedApp');
  return id && /^[A-Za-z0-9_-]{1,128}$/.test(id) ? id : '';
}

function CreateApp({ actions, close, open }: { actions: BotInstallActions; close: () => void; open: (id: string) => void }) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  function submit(e: FormEvent) {
    e.preventDefault();
    if (actions.busy || !name.trim()) return;
    void actions.run(async () => {
      const row = await Apps.create({ name: name.trim(), ...(description.trim() ? { description: description.trim() } : {}) });
      open(row.application.id);
      actions.show(row.token);
    });
  }
  return <Dialog open title="Create application" onClose={() => { if (!actions.busy) close(); }}>
    <form className="tp-stack" onSubmit={submit}>
      <p className="tp-description">This app belongs to your account. Community managers decide where to install it.</p>
      <TextField label="Application name" value={name} onChange={event => setName(event.target.value)} maxLength={64} required />
      <TextField label="Application description (optional)" value={description} onChange={event => setDescription(event.target.value)} maxLength={500} />
      <div className="tp-actions">
        <Button type="submit" disabled={actions.busy || !name.trim()}>Create app</Button>
        <Button tone="quiet" disabled={actions.busy} onClick={close}>Cancel</Button>
      </div>
    </form>
  </Dialog>;
}

function AddLink({ code, enabled }: { code: string; enabled: boolean }) {
  const field = useRef<HTMLInputElement>(null);
  const [notice, setNotice] = useState('');
  const url = new URL(routeHref(botInstallPath(code)), window.location.origin).href;
  async function copy() {
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard unavailable');
      await navigator.clipboard.writeText(url);
      setNotice('Add Link copied.');
    } catch {
      field.current?.focus();
      field.current?.select();
      setNotice('Link selected. Copy it using your browser or keyboard.');
    }
  }
  return <div className="tp-stack">
    <label className="tp-field">Add Link URL
      <input ref={field} className="ui-input" value={url} readOnly onFocus={event => event.currentTarget.select()} />
    </label>
    <div><Button tone="quiet" disabled={!enabled} onClick={() => void copy()}>Copy Add Link</Button></div>
    {notice ? <p role="status">{notice}</p> : null}
  </div>;
}

function OwnedAppDetail({ id, actions, back, changed }: { id: string; actions: BotInstallActions; back: () => void; changed: () => void }) {
  const result = useRead(signal => Apps.detail(id, signal), [id]);
  const application = result.data?.application;
  const [section, setSection] = useState<'general' | 'bot' | 'installation'>('general');
  const panels: Record<typeof section, string> = {general:'General Information', bot:'Bot', installation:'Installation'};
  function item(id: typeof section, value: ReactNode) { return section === id ? value : null; }
  return <div className="tp-stack">
    <button type="button" className="td-portal-back" onClick={back}><Icon name="chevron-left" size={16}/> All applications</button>
    <LoadState waiting={result.waiting && 'Loading application…'} error={result.error} retry={result.retry} />
    {application && result.data ? <>
      <header className="td-application-heading">
        <PortalAppMark name={application.name} />
        <div><p>Owned by you</p><h2>{application.name}</h2></div>
      </header>
      <div className="td-application-layout">
        <nav className="td-application-nav" aria-label="Application sections">
          {(Object.keys(panels) as Array<keyof typeof panels>).map(id => <Button key={id} tone="quiet"
            aria-pressed={section === id} onClick={() => setSection(id)}>{panels[id]}</Button>)}
        </nav>
        <div className="tp-stack td-application-content">
      {item('general', <Card title="General Information">
        <div className="tp-stack">
          <dl className="td-app-facts">
            <div><dt>Application ID</dt><dd><code>{application.id}</code></dd></div>
            <div><dt>Description</dt><dd>{application.description || 'No description'}</dd></div>
            <div><dt>Granted scopes</dt><dd>{application.scopes.join(', ')}</dd></div>
          </dl>
        </div>
      </Card>)}
      {item('bot', <Card title="Bot">
        <div className="tp-stack">
          <p className="tp-description">Keep the token on the host running your bot. This one token covers approved installs. It is never part of the Add Link.</p>
          <div><Button tone="quiet" disabled={actions.busy} onClick={() => actions.ask({
            title: 'Rotate bot token?', description: 'The current token will stop working in every installed community.',
            label: 'Rotate token', danger: true, action: async () => { const next = await Apps.rotate(id); actions.show(next.token); },
          })}>Rotate token</Button></div>
        </div>
      </Card>)}
      {item('installation', <Card title="Installation">
        <div className="tp-stack">
          <p className="tp-description">Share this reusable Add Link. A signed-in community manager chooses the destination and approves the requested scopes.</p>
          <p>New installations are <strong>{application.installEnabled ? 'enabled' : 'paused'}</strong>.</p>
          <AddLink code={application.installCode} enabled={application.installEnabled} />
          <div><Button tone="quiet" disabled={actions.busy} onClick={() => actions.ask({
            title: application.installEnabled ? 'Pause new installations?' : 'Allow new installations?',
            description: 'Existing installations and the Add Link will not change.',
            label: application.installEnabled ? 'Pause new installations' : 'Allow new installations',
            action: async () => { await Apps.setInstallEnabled(id, !application.installEnabled); result.retry(); changed(); },
          })}>{application.installEnabled ? 'Pause new installations' : 'Allow new installations'}</Button></div>
        </div>
      </Card>)}
      {item('installation', <Card title="Installed communities">
        {result.data.installations.length ? <ul className="td-install-list">{result.data.installations.map(row => <li className="td-row" key={row.id}>
          <div><strong>{row.serverName}</strong><p className="tp-description">Installed <DateLabel value={row.installedAt} /> · {row.revokedAt ? 'Removed' : row.scopes.join(', ')}</p></div>
          {!row.revokedAt ? <Button tone="quiet" disabled={actions.busy} onClick={() => actions.ask({
            title: 'Remove installation?', description: 'This bot will lose access to this community. Other installations are unaffected.',
            label: 'Remove installation', danger: true, action: async () => { await Apps.uninstall(row.id); result.retry(); },
          })}>Remove installation</Button> : null}
        </li>)}</ul> : <p className="tp-description">No installations yet.</p>}
      </Card>)}
        </div>
      </div>
    </> : null}
  </div>;
}

export function OwnedBotApplications({ actions }: { actions: BotInstallActions }) {
  const list = useRead(Apps.list, []);
  const [id, setId] = useState(readAppId);
  const [creating, setCreating] = useState(false);
  useEffect(() => {
    const update = () => { setId(readAppId()); setCreating(false); };
    window.addEventListener('popstate', update);
    window.addEventListener('trycord:navigate', update);
    return () => { window.removeEventListener('popstate', update); window.removeEventListener('trycord:navigate', update); };
  }, []);
  function open(next: string) {
    const url = routeHref('/portal/applications') + (next ? '?ownedApp=' + encodeURIComponent(next) : '');
    if (window.location.pathname + window.location.search !== url) history.pushState(null, '', url);
    setCreating(false);
    setId(next);
  }
  const apps = list.data?.applications || [];
  return <section className="td-portfolio tp-stack" aria-labelledby="td-owned-apps">
    <h2 id="td-owned-apps">Your applications</h2>
    {id ? <OwnedAppDetail key={id} id={id} actions={actions} back={() => open('')} changed={list.retry} /> : <>
      <div className="td-portfolio-create"><Button disabled={actions.busy} onClick={() => setCreating(true)}>New application</Button></div>
      <LoadState waiting={list.waiting && 'Loading your applications…'} error={list.error} retry={list.retry} />
      {!list.waiting && !list.error && !apps.length ? <div className="td-portal-empty"><Icon name="box" size={23} />
        <strong>No applications yet</strong><p>Create an app without choosing a community. Install it later using its Add Link.</p>
      </div> : null}
      {apps.length ? <ul className="td-portfolio-list" aria-label="Your applications">{apps.map(app => <li key={app.id}>
        <button type="button" className="td-portfolio-card" aria-label={'Manage ' + app.name} onClick={() => open(app.id)}>
          <span className="td-portfolio-card-top"><PortalAppMark name={app.name} /></span>
          <strong>{app.name}</strong>
          <span className="td-portfolio-description">{app.description || 'No description'}</span>
          <span className="td-portfolio-source"><span>{app.installEnabled ? 'Install link enabled' : 'New installs paused'}</span><Icon name="chevron-right" size={17} /></span>
        </button>
      </li>)}</ul> : null}
    </>}
    {creating ? <CreateApp actions={actions} close={() => setCreating(false)} open={next => { open(next); list.retry(); }} /> : null}
  </section>;
}
