import { useEffect, useRef, useState, type FormEvent } from 'react';
import { BotInstallManagementApi as Installs, type BotInstallation } from '../../platform/botInstallManagementApi';
import { botInstallPath } from '../../platform/botInstallLinks';
import { routeHref } from '../../platform/router';
import { Button, Card, TextField } from '../../ui/primitives';
import { DateLabel, LoadState, useRead } from '../../screens/PageDirectory';

export type BotInstallActions = {
  run: (work: () => Promise<void>) => Promise<void>;
  busy: boolean;
  show: (value: string) => void;
  ask: (value: { title: string; description: string; label: string; action: () => Promise<void>; danger?: boolean }) => void;
};

function ExpiryTime({ value }: { value: string }) {
  const expiry = new Date(value);
  return Number.isNaN(expiry.getTime()) ? null : <time dateTime={expiry.toISOString()}>
    {expiry.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}
  </time>;
}

function Scopes({ values }: { values: string[] }) {
  return <ul className="td-install-grants" aria-label="Granted scopes">{values.map(value => <li key={value}><code>{value}</code></li>)}</ul>;
}

function CreatedInstallLink({ code, close }: { code: string; close: () => void }) {
  const field = useRef<HTMLInputElement>(null);
  const [notice, setNotice] = useState('');
  const url = new URL(routeHref(botInstallPath(code)), window.location.origin).href;
  useEffect(() => { field.current?.focus(); }, []);
  async function copy() {
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard unavailable');
      await navigator.clipboard.writeText(url);
      setNotice('Bot install link copied.');
    } catch {
      field.current?.focus();
      field.current?.select();
      setNotice('Link selected. Copy it using your browser or keyboard.');
    }
  }
  return <section className="tp-stack" aria-label="New bot install link">
    <p className="tp-description">Copy this link now. The address cannot be retrieved again. It contains no bot token.</p>
    <label className="tp-field">Bot install URL
      <input ref={field} className="ui-input" value={url} readOnly onFocus={event => event.currentTarget.select()} />
    </label>
    <div className="tp-actions"><Button onClick={() => void copy()}>Copy bot install link</Button><Button tone="quiet" onClick={close}>Done with link</Button></div>
    {notice ? <p role="status">{notice}</p> : null}
  </section>;
}

export function ApplicationInstallManagement({ appId, appName, active, actions }: { appId: string; appName: string; active: boolean; actions: BotInstallActions }) {
  const links = useRead(signal => Installs.invites(appId, signal), [appId]);
  const targets = useRead(signal => Installs.installations(appId, signal), [appId]);
  const [scopes, setScopes] = useState<string[]>([]);
  const [expiry, setExpiry] = useState('24');
  const [destination, setDestination] = useState('');
  const targetServerId = destination.trim();
  const validDestination = !targetServerId || /^[A-Za-z0-9_-]{1,64}$/.test(targetServerId);
  const [review, setReview] = useState<{ scopes: string[]; hours: number; targetServerId: string } | null>(null);
  const [created, setCreated] = useState<{ id: string; code: string } | null>(null);
  const grants = links.data?.scopes || [];
  const selected = scopes.filter(scope => grants.some(grant => grant.name === scope));
  const hours = Number(expiry);
  const validExpiry = Number.isInteger(hours) && hours >= 1 && hours <= 168;

  function prepareReview(event: FormEvent) {
    event.preventDefault();
    if (!active || !selected.length || !validExpiry || !validDestination || created || actions.busy) return;
    setReview({ scopes: selected, hours, targetServerId });
  }

  function create() {
    if (!active || !review || created || actions.busy || !review.scopes.every(scope => grants.some(grant => grant.name === scope))) return;
    void actions.run(async () => {
      const result = await Installs.createInvite(appId, { scopes: review.scopes, expiresInHours: review.hours,
        ...(review.targetServerId ? { targetServerId: review.targetServerId } : {}) });
      setReview(null);
      setCreated({ id: result.invite.id, code: result.code });
      setScopes([]);
      links.retry();
    });
  }

  return <div className="tp-stack">
    <Card title={'Bot install links · ' + appName}>
      <div className="tp-stack">
        <p className="tp-description">People can review this app and its requested scopes before approving it for a community they manage on this instance. A link does not grant access by itself.</p>
        <LoadState {...links} />
        {created ? <CreatedInstallLink key={created.id} code={created.code} close={() => setCreated(null)} /> : null}
        {links.data ? <>
          {active && review && !created ? <section className="tp-stack" aria-labelledby="td-install-review-heading">
            <h3 id="td-install-review-heading">Review install link</h3>
            <p className="tp-description">{review.targetServerId
              ? <>Only a manager of community <code>{review.targetServerId}</code> can approve this link. They will see the community name before installing.</>
              : 'A manager can approve this link in any eligible community on this instance. This link is not locked to a destination.'}</p>
            <p className="tp-description">Expires {review.hours} {review.hours === 1 ? 'hour' : 'hours'} after creation.</p>
            <ul className="td-install-list" aria-label="Permissions to request">{review.scopes.map(scope => <li key={scope}>
              <code>{scope}</code><p className="tp-description">{grants.find(grant => grant.name === scope)?.description || 'No longer available'}</p>
            </li>)}</ul>
            <div className="tp-actions">
              <Button tone="quiet" disabled={actions.busy} onClick={() => setReview(null)}>Edit link settings</Button>
              <Button disabled={actions.busy || !review.scopes.every(scope => grants.some(grant => grant.name === scope))} onClick={create}>Create bot install link</Button>
            </div>
          </section> : active && grants.length && !created ? <form className="tp-stack" onSubmit={prepareReview}>
            <fieldset className="td-grants"><legend>Scopes to request</legend>
              {grants.map(grant => <label key={grant.name} className="td-scope">
                <input type="checkbox" checked={selected.includes(grant.name)} disabled={actions.busy}
                  onChange={event => setScopes(event.target.checked ? [...selected, grant.name] : selected.filter(name => name !== grant.name))} />
                <span><code>{grant.name}</code><span className="tp-description">{grant.description}</span></span>
              </label>)}
            </fieldset>
            <TextField label="Expires after (hours)" type="number" min={1} max={168} step={1} value={expiry} required
              onChange={event => setExpiry(event.target.value)} />
            <TextField label="Destination community ID (optional)" value={destination} maxLength={64}
              onChange={event => setDestination(event.target.value)} />
            <p className="tp-description">Enter a community ID to restrict this link to that community. A manager must still approve it. Leave blank for any eligible community.</p>
            <div><Button type="submit" disabled={actions.busy || !validExpiry || !validDestination || !selected.length}>Review install link</Button></div>
          </form> : !active ? <p className="tp-description">Only active applications can issue new install links.</p>
            : !grants.length ? <p className="tp-description">This app has no scopes that can be granted to a separate installation.</p> : null}
          {links.data.invites.length ? <ul className="td-install-list" aria-label="Issued install links">{links.data.invites.map(invite => {
            const status = invite.revokedAt ? 'Revoked' : Date.parse(invite.expiresAt) <= Date.now() ? 'Expired' : 'Active';
            return <li className="td-row" key={invite.id}>
              <div><strong>{status}</strong><p className="tp-description">Created <DateLabel value={invite.createdAt} /> · Expires <ExpiryTime value={invite.expiresAt} /></p>
                <Scopes values={invite.scopes} />{invite.targetServerId ? <p className="tp-description">Destination: <code>{invite.targetServerId}</code></p> : null}</div>
              {status === 'Active' ? <Button tone="quiet" disabled={actions.busy} onClick={() => actions.ask({
                title: 'Revoke bot install link?', description: 'No new installations can use this link. Existing installations are not removed.',
                label: 'Revoke install link', danger: true, action: async () => {
                  await Installs.revokeInvite(appId, invite.id);
                  if (created?.id === invite.id) setCreated(null);
                  links.retry();
                },
              })}>Revoke install link</Button> : null}
            </li>;
          })}</ul> : <p className="tp-description">No install links issued.</p>}
        </> : null}
      </div>
    </Card>
    <Card title={'Installed communities · ' + appName}>
      <p className="tp-description">Permissions are approved separately for each community. Removing an installation only removes access in that community.</p>
      <LoadState {...targets} empty={targets.data?.installations.length === 0 ? 'This app is not installed in another community.' : undefined} />
      {targets.data ? <InstallationRows rows={targets.data.installations} sourceAppId={appId} canRotate={active} actions={actions} refresh={targets.retry} /> : null}
    </Card>
  </div>;
}

function InstallationRows({ rows, sourceAppId, canRotate = false, actions, refresh }: { rows: BotInstallation[]; sourceAppId?: string; canRotate?: boolean; actions: BotInstallActions; refresh: () => void }) {
  return <ul className="td-install-list">{rows.map(row => {
    const title = sourceAppId ? row.serverName : row.applicationName || 'Installed bot';
    return <li className="td-row" key={row.id}><div>
      <strong>{title}</strong><p className="tp-description">{row.revokedAt ? 'Removed' : 'Installed'} · <DateLabel value={row.installedAt} /></p>
      <Scopes values={row.scopes} />
    </div>{!row.revokedAt ? <div className="tp-actions">
      {sourceAppId && canRotate ? <Button tone="quiet" disabled={actions.busy} onClick={() => actions.ask({
        title: 'Rotate installation token?', description: 'This immediately invalidates the current token for ' + title + '. The replacement is shown once.',
        label: 'Rotate installation token', action: async () => { actions.show((await Installs.rotate(sourceAppId, row.id)).token); refresh(); },
      })}>Rotate installation token</Button> : null}
      <Button tone="danger" disabled={actions.busy} onClick={() => actions.ask({
        title: 'Remove bot installation?', description: 'The bot will lose access to ' + row.serverName + '. Other installations are unaffected.',
        label: 'Remove installation', danger: true, action: async () => { await Installs.uninstall(row.id); refresh(); },
      })}>Remove installation</Button>
    </div> : null}</li>;
  })}</ul>;
}

export function CommunityInstalledBots({ serverId, actions }: { serverId: string; actions: BotInstallActions }) {
  const result = useRead(signal => Installs.community(serverId, signal), [serverId]);
  return <Card title="Bots installed in this community">
    <p className="tp-description">Review or remove bots approved for this community. Their developers manage credentials separately.</p>
    <LoadState {...result} empty={result.data?.installations.length === 0 ? 'No separately installed bots.' : undefined} />
    {result.data ? <InstallationRows rows={result.data.installations} actions={actions} refresh={result.retry} /> : null}
  </Card>;
}
